#!/bin/bash
# Starts the whole system from its images with throwaway data, and checks what a user depends on.
set -euo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite paths meant for the containers
export SERVER_NAME=localhost HTTP_PORT=18080 HTTPS_PORT=18443 POSTGRES_PASSWORD=smoke$RANDOM$RANDOM JWT_SECRET=$(openssl rand -hex 48) ADMIN_EMAIL=admin@smoke.test ADMIN_PASSWORD="Smoke-$(openssl rand -hex 8)"
compose() { docker compose -p hrms-smoke "$@"; }
trap 'code=$?; [ $code = 0 ] || compose logs --tail 40; compose down -v --remove-orphans >/dev/null 2>&1; exit $code' EXIT
compose up -d --wait --no-build db redis server web backup

site=https://localhost:18443
get() { curl -ksS --fail-with-body "$@"; }
get $site/api/v1/health | grep -q '"ok"' && echo "ok   API answers over HTTPS"
get $site/employees | grep -q 'id="root"' && echo "ok   pages load from any address"
curl -ksSI $site/ | grep -qi strict-transport-security && echo "ok   security headers"
[ "$(curl -sS -o /dev/null -w '%{http_code}' http://localhost:18080/)" = 301 ] && echo "ok   HTTP redirects to HTTPS"
token=$(get -H 'Content-Type: application/json' -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" $site/api/v1/auth/login | sed 's/.*"accessToken":"\([^"]*\)".*/\1/')
get -H "Authorization: Bearer $token" $site/api/v1/users | grep -q "$ADMIN_EMAIL" && echo "ok   first admin signs in"
[ "$(curl -ksS -o /dev/null -w '%{http_code}' $site/api/v1/users)" = 401 ] && echo "ok   nothing without signing in"

run() { compose exec -T backup sh -c "$1"; }
run 'echo kept > /uploads/smoke.txt && BACKUP_DIR=/tmp/b sh /scripts/backup.sh once' | grep Verified && echo "ok   backup restores"
compose stop server >/dev/null 2>&1
run "psql -qc 'DELETE FROM \"User\"' && rm /uploads/smoke.txt && sh /scripts/restore.sh /tmp/b/hrms-*.dump" | grep -q Restored
[ "$(run "psql -Atc 'SELECT count(*) FROM \"User\"'")" = 1 ] && run 'grep -q kept /uploads/smoke.txt' && echo "ok   deleted data and files come back"
compose start server >/dev/null 2>&1
for _ in $(seq 30); do get $site/api/v1/health >/dev/null 2>&1 && break; sleep 1; done
get $site/api/v1/health >/dev/null && echo "ok   API returns after a restart"
echo "SMOKE TEST PASSED"
