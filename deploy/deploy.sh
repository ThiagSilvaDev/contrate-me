#!/usr/bin/env bash
# Puts the release in `next/` in production. The deploy workflow sends it to the server and runs
# this there: `next/deploy.sh <registry user>`, with the registry's token on standard input.
#
#   current/    the release in use: compose.yaml, .env and these scripts
#   previous/   the one before it, which returns if a new one does not start
#   backups/    see backup.sh
#   deploy.log  everything the last deploy printed
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

# GitHub may give up on a deploy that is still running here.
exec 9>.lock
flock -n 9 || { echo 'Another deploy is still running on the server.'; exit 1; }

# Anyone can read the workflow's log, and an error of the database may quote personal data. So
# the details stay here and only the name of each step goes there.
exec 3>&1 >deploy.log 2>&1
say() {
  echo "== $1"
  echo "$1" >&3 || true
}
# Losing the connection must not leave a deploy half done.
trap '' HUP PIPE

registry_auth=$(mktemp -d)
finish() {
  local code=$?
  rm -rf "$registry_auth"
  ((code == 0)) || say 'The deploy failed. The details are in contrate-me/deploy.log, on the server.'
}
trap finish EXIT

# compose <release> <arguments of docker compose>
compose() (
  cd "$1"
  shift
  docker compose "$@"
)

start() {
  compose current up --detach --wait --wait-timeout 120 --remove-orphans
}

mkdir -p backups
# The backups belong to the account that runs this.
echo "SERVER_USER='$(id -u):$(id -g)'" >>next/.env

say 'Downloading the images'
image=$(sed -n "s/^IMAGE='\(.*\)'$/\1/p" next/.env)
DOCKER_CONFIG=$registry_auth docker login "${image%%/*}" --username "$1" --password-stdin
DOCKER_CONFIG=$registry_auth compose next pull --quiet web api
compose next pull --quiet postgres

say 'Saving a backup'
compose next up --detach --wait postgres
compose next run --rm -T backup now

say 'Updating the database'
compose next run --rm -T api node apps/api/dist/db/migrate.js

say 'Starting the new version'
rm -rf previous
[[ ! -d current ]] || mv current previous
mv next current
if ! start; then
  # Its reasons for not starting are written to be public: settings and codes, no content.
  compose current logs --no-log-prefix --tail 200 api | grep '"level":"fatal"' | tail -n 1 >&3 || true
  if [[ -d previous ]]; then
    say 'It did not start. Going back to the previous version'
    rm -rf failed
    mv current failed
    mv previous current
    start
    say 'The previous version is running again'
  fi
  exit 1
fi

if grep -q '^GRAFANA_WRITE_TOKEN=' current/.env; then
  say 'Starting the monitoring'
  password=$(openssl rand -hex 24)
  compose current exec -T postgres psql -U contrate_me -d contrate_me \
    --set=ON_ERROR_STOP=1 --set=password="$password" <current/observability/postgres-monitor.sql
  POSTGRES_MONITOR_URL="postgresql://monitor:$password@postgres:5432/contrate_me?sslmode=disable" \
    docker compose --env-file current/.env -f current/observability/compose.yaml \
    up --detach --force-recreate
fi

say 'Removing the images of older versions'
docker image prune --all --force \
  --filter label=org.opencontainers.image.source=https://github.com/ThiagSilvaDev/contrate-me

say 'Done'
