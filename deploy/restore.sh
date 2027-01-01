#!/bin/sh
# restore.sh FILE.dump   replaces the whole database, and the uploads when their archive sits next to the dump.
# Stop the server and sync-service first. Keeps the old database as <name>_before_restore.
set -eu
file=$1
db=$PGDATABASE
export PGDATABASE=postgres
[ -s "$file" ] || { echo "No such backup: $file" >&2; exit 1; }
createdb "${db}_restoring"
pg_restore --exit-on-error --no-owner -d "${db}_restoring" "$file" || { dropdb "${db}_restoring"; exit 1; }
# Only now is the running database touched.
psql -Xq -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$db'" >/dev/null
dropdb --if-exists "${db}_before_restore"
psql -Xq -v ON_ERROR_STOP=1 -c "ALTER DATABASE \"$db\" RENAME TO \"${db}_before_restore\"" -c "ALTER DATABASE \"${db}_restoring\" RENAME TO \"$db\""
uploads="${file%.dump}.uploads.tgz"
if [ -s "$uploads" ] && [ -d /uploads ]; then tar -xzf "$uploads" -C /uploads; fi
echo "Restored $file. The previous database is kept as ${db}_before_restore."
