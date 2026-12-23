#!/usr/bin/env bash
# Builds the checked-out version and puts it in production: `sudo deploy/deploy.sh`.
# The first deploy and every update are the same command. Guide: docs/DEPLOY.md
#
# Arguments go to the migration, such as `--adopt` for a database older than migrations.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly IMAGE=contrate-me-api
readonly BACKUP_DIR=${BACKUP_DIR:-/var/backups/contrate-me}
readonly BACKUPS_KEPT=10

step() { printf '\n==> %s\n' "$*"; }
fail() {
  printf '\nERROR: %s\n' "$*" >&2
  exit 1
}
compose() { deploy/compose.sh "$@"; }
image_id() { docker image inspect --format '{{.Id}}' "$IMAGE:$1" 2>/dev/null || true; }

# How many migrations the database has, to tell whether this deploy changed it.
applied_migrations() {
  compose exec -T postgres psql -U contrate_me -d contrate_me -Atc \
    'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL' \
    2>/dev/null || echo 0
}

start_api() { compose up -d --wait --wait-timeout 120 api; }

# Starts the version that was running before this deploy.
go_back() {
  if [[ -z $before ]]; then
    # There was none: the next deploy must not take this one for a working version.
    compose rm --stop --force api
    docker image rm "$IMAGE:current" >/dev/null || true
    return
  fi
  step 'Starting the previous version again'
  docker tag "$before" "$IMAGE:current"
  start_api || fail 'The previous version did not start either. See: sudo deploy/compose.sh logs api'
}

exec 9>/var/lock/contrate-me-deploy.lock
flock -n 9 || fail 'Another deploy is running.'

compose config --quiet || fail 'Fix the settings above. Nothing was changed.'
revision=$(git rev-parse --short HEAD)
[[ -z $(git status --porcelain) ]] ||
  fail 'The repository has local changes, so this would not be a known version. Nothing was changed.'

step "Building version $revision"
docker build --provenance=false --label contrate-me.image=api \
  --label "org.opencontainers.image.revision=$revision" \
  -f deploy/Dockerfile -t "$IMAGE:next" .

step 'Starting the database'
compose up -d --wait postgres

# From here to the end the app is offline, so the backup has everything people wrote.
step 'Stopping the API and backing up the database'
before=$(image_id current)
compose stop api
umask 077
mkdir -p "$BACKUP_DIR"
backup="$BACKUP_DIR/$(date +%Y%m%d-%H%M%S)-before-$revision.dump"
if ! compose exec -T postgres pg_dump -U contrate_me -Fc contrate_me >"$backup.partial"; then
  [[ -z $before ]] || go_back
  fail 'The backup failed, so nothing was updated.'
fi
mv "$backup.partial" "$backup"
echo "Saved $backup"

step 'Updating the database'
migrations_before=$(applied_migrations)
docker tag "$IMAGE:next" "$IMAGE:current"
if ! compose run --rm --no-deps -T api node apps/api/dist/db/migrate.js "$@"; then
  [[ $(applied_migrations) == "$migrations_before" ]] ||
    fail "Some migrations were applied before one failed. The app is offline; docs/DEPLOY.md says how to restore $backup"
  go_back
  fail 'The database update failed, and its structure is as it was.'
fi

step 'Starting the API'
if ! start_api; then
  compose logs --no-log-prefix --tail 30 api >&2
  [[ $(applied_migrations) == "$migrations_before" ]] ||
    fail "Version $revision did not start, and the database was already updated. docs/DEPLOY.md says how to restore $backup"
  go_back
  fail "Version $revision did not start."
fi
compose up -d

# The last working version stays, to go back to. Older ones and older backups go.
[[ -z $before || $before == "$(image_id current)" ]] || docker tag "$before" "$IMAGE:previous"
docker image rm "$IMAGE:next" >/dev/null
docker image prune -f --filter label=contrate-me.image=api >/dev/null
find "${BACKUP_DIR:?}" -maxdepth 1 -name '*-before-*.dump' -printf '%f\n' | sort -r |
  tail -n "+$((BACKUPS_KEPT + 1))" | while read -r name; do rm -f "${BACKUP_DIR:?}/${name:?}"; done

step "Version $revision is running"
compose exec -T api node -e "fetch('http://127.0.0.1:3001/api/health').then((r) => r.text()).then(console.log)"
