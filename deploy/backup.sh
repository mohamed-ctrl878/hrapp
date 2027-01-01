#!/bin/sh
# backup.sh once    back up the database and uploads now, then prove that the backup restores
# backup.sh daily   do that every day at BACKUP_HOUR (UTC), and delete what is older than KEEP_DAYS
# backup.sh verify FILE
# Uses the standard PGHOST, PGUSER, PGPASSWORD, and PGDATABASE.
set -eu
DIR=${BACKUP_DIR:-/backups}

counts() {
  # Exact rows per table, which shows that the data came back and not only the tables.
  psql -d "$1" -AtXq -v ON_ERROR_STOP=1 -c "SELECT format('SELECT %L || '' '' || count(*) FROM public.%I', tablename, tablename) FROM pg_tables WHERE schemaname = 'public' ORDER BY 1" \
    | while read -r q; do psql -d "$1" -AtXq -v ON_ERROR_STOP=1 -c "$q"; done
}

verify() {
  scratch="verify_$$"
  createdb "$scratch"
  trap 'dropdb --if-exists "$scratch"' EXIT
  pg_restore --exit-on-error --no-owner -d "$scratch" "$1"
  rows=$(counts "$scratch")
  [ "$(echo "$rows" | wc -l)" -gt 5 ] || { echo "Backup $1 restored without its tables" >&2; exit 1; }
  echo "$rows" | grep -qE '^User [1-9]' || { echo "Backup $1 restored without any users" >&2; exit 1; }
  dropdb "$scratch"
  trap - EXIT
  echo "Verified $1: $(echo "$rows" | awk '{n += $2} END {print NR " tables, " n " rows"}')"
}

once() {
  mkdir -p "$DIR"
  name="$DIR/hrms-$(date -u +%Y%m%d-%H%M%S)"
  # A file gets its final name only when complete, so a broken one is never taken for a backup.
  pg_dump -Fc -f "$name.dump.part"
  mv "$name.dump.part" "$name.dump"
  if [ -d /uploads ]; then tar -czf "$name.uploads.tgz.part" -C /uploads . && mv "$name.uploads.tgz.part" "$name.uploads.tgz"; fi
  verify "$name.dump"
}

case "${1:-daily}" in
  once) once ;;
  verify) verify "$2" ;;
  daily)
    while true; do
      now=$(date -u +%s)
      next=$(( now - now % 86400 + ${BACKUP_HOUR:-1} * 3600 ))
      [ "$next" -gt "$now" ] || next=$(( next + 86400 ))
      sleep $(( next - now ))
      # A new process, so a failure is reported and tomorrow's backup still runs.
      if sh "$0" once; then find "$DIR" -name 'hrms-*' -mtime "+${KEEP_DAYS:-14}" -delete; else echo "BACKUP FAILED" >&2; fi
    done ;;
  *) echo "Usage: backup.sh once|daily|verify FILE" >&2; exit 2 ;;
esac
