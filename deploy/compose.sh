#!/usr/bin/env bash
# `docker compose` for the production server, such as `sudo deploy/compose.sh logs -f api`.
#
# Settings come from ENV_FILE. Without that file they come from the environment, so a secrets
# manager can run this instead: `<its run command> -- deploy/compose.sh up -d`.
set -euo pipefail

env_file=${ENV_FILE:-/etc/contrate-me/env}
if [[ -e $env_file ]]; then
  mode=$(stat -Lc %a "$env_file")
  if [[ $mode != 600 && $mode != 400 ]]; then
    echo "$env_file holds secrets and others can read it. Run: chmod 600 $env_file" >&2
    exit 1
  fi
elif [[ -n ${ENV_FILE:-} ]]; then
  echo "$env_file does not exist." >&2
  exit 1
else
  # Named, so Compose does not pick up a `.env` left in this folder.
  env_file=/dev/null
fi

exec docker compose --env-file "$env_file" -f "$(dirname "$0")/compose.yaml" "$@"
