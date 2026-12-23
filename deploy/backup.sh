#!/bin/sh
# Backups of the production database, in `backups/` on the server for 14 days.
#   backup.sh daily            one a day, for as long as it runs: the `backup` service
#   backup.sh now              one now: each deploy, before it touches the database
#   backup.sh restore <file>   puts one back; docs/DEPLOYMENT.md has the steps
set -eu
umask 077
cd /backups

DATABASE=contrate_me
KEEP_DAYS=14

# The same format as the API's log, which Grafana reads (docs/OBSERVABILITY.md).
log() {
  echo "{\"level\":\"$1\",\"msg\":\"$2\"}"
}

save() {
  name="$1-$(date -u +%Y%m%d-%H%M%S)"
  pg_dump --format=custom --file="$name.partial" "$DATABASE" || return 1
  # A file cut short has no readable list of contents.
  pg_restore --list "$name.partial" >/dev/null || return 1
  mv "$name.partial" "$name.dump" || return 1
  find . -name '*.dump' -mtime "+$KEEP_DAYS" -delete
  find . -name '*.partial' -mmin +60 -delete
}

case "${1:-}" in
daily)
  while :; do
    # Looking for a recent file, instead of waiting a day, survives restarts and failures.
    if [ -z "$(find . -name 'daily-*.dump' -mmin -1435)" ]; then
      if save daily; then log info 'Backup finished'; else log error 'Backup failed'; fi
    fi
    sleep 600
  done
  ;;
now)
  save deploy
  ;;
restore)
  [ -r "${2:-}" ] || { echo "Choose one of: $(ls ./*.dump)" >&2; exit 1; }
  # Loaded next to the current database, which only then gives up its name and is kept.
  replaced="${DATABASE}_replaced_$(date -u +%Y%m%d_%H%M%S)"
  dropdb --if-exists "${DATABASE}_restored"
  createdb "${DATABASE}_restored"
  pg_restore --exit-on-error --single-transaction --no-owner --dbname="${DATABASE}_restored" "$2"
  psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 --dbname=postgres --output=/dev/null <<SQL
ALTER DATABASE $DATABASE ALLOW_CONNECTIONS false;
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$DATABASE';
ALTER DATABASE $DATABASE RENAME TO $replaced;
ALTER DATABASE ${DATABASE}_restored RENAME TO $DATABASE;
SQL
  echo "Restored $2. The database from before is still there, as $replaced."
  ;;
*)
  echo 'Use daily, now or restore <file>.' >&2
  exit 1
  ;;
esac
