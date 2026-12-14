#!/usr/bin/env bash
# Follows and Bazaar Day reminders (apps/api/src/routes/follows.ts, lib/follow-store.ts, lib/reminder-sender.ts) against
# a DISPOSABLE PostgreSQL cluster at migration 0018, connected as vb_app. Same disposable-cluster rules as verify-bazaar-day.sh: own cluster "vbx-follows-verify", own socket
# directory, 127.0.0.1 only on a random high port, deleted at the end; no hosted credentials are read.
# PGBIN selects the binaries (default $HOME/pg17.11/bin); VBX_PG_IMAGE=postgres:17.11 runs the server from that Docker image instead.
#   bash docs/database/audit/tools/verify-follows.sh        (from the repository root)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"; B=${PGBIN:-$HOME/pg17.11/bin}
for v in DATABASE_URL MIGRATION_DATABASE_URL PGHOST PGPORT PGSERVICE PGPASSWORD; do [ -n "${!v:-}" ] && { echo "refusing: $v is set"; exit 2; }; done
D=$(mktemp -d); PORT=$((57000 + RANDOM % 1000)); APP=$(openssl rand -hex 24); TOK=$(openssl rand -hex 16)
# Server: by default the PGBIN binaries. With VBX_PG_IMAGE (e.g. postgres:17.11) the SERVER runs from that Docker image (host
# network, the same disposable directory, same settings) and the clients (psql, bun) stay on the host. Same as verify-bazaar-day.sh.
CN="vbx-follows-verify-$$"
cleanup(){
  if [ -n "${VBX_PG_IMAGE:-}" ]; then docker rm -f "$CN" >/dev/null 2>&1 || true; else "$B/pg_ctl" -D "$D/pg" stop -m fast >/dev/null 2>&1 || true; fi
  rm -rf "$D"
}
trap cleanup EXIT
if [ -n "${VBX_PG_IMAGE:-}" ]; then
  chmod 777 "$D"
  docker run -d --name "$CN" --network host --user postgres -v "$D:$D" --entrypoint bash "$VBX_PG_IMAGE" -c "set -e
    P=\$(dirname \$(ls /usr/lib/postgresql/*/bin/postgres | tail -1))
    \$P/initdb -D $D/pg -U supabase_admin -A trust >/dev/null
    printf 'host all all 127.0.0.1/32 scram-sha-256\n' >> $D/pg/pg_hba.conf
    exec \$P/postgres -D $D/pg -p $PORT -k $D -c listen_addresses=127.0.0.1 -c cluster_name=vbx-follows-verify" >/dev/null
  for _ in $(seq 1 60); do "$B/pg_isready" -q -h "$D" -p "$PORT" && break; sleep 1; done
  "$B/pg_isready" -q -h "$D" -p "$PORT" || { echo "server container did not start"; docker logs "$CN" 2>&1 | tail -20; exit 1; }
else
  "$B/initdb" -D "$D/pg" -U supabase_admin -A trust >/dev/null
  printf "host all all 127.0.0.1/32 scram-sha-256\n" >> "$D/pg/pg_hba.conf"
  "$B/pg_ctl" -D "$D/pg" -o "-p $PORT -k $D -c listen_addresses=127.0.0.1 -c cluster_name=vbx-follows-verify" -l "$D/log" start >/dev/null
fi
E=(env PATH="$B:$PATH" PGHOST="$D" PGPORT=$PORT VB_DISPOSABLE_TOKEN=$TOK)
"${E[@]}" psql -X -At -U supabase_admin -d postgres -c "select 'server :: ' || version()"
echo "commit $(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
"${E[@]}" bash "$ROOT/docs/database/audit/tools/build-local-replica.sh" 0014 | grep -E '^applied 0014'
"${E[@]}" bash "$ROOT/docs/database/audit/tools/build-local-replica.sh" --continue | grep -E '^applied 001[5-8]'
"${E[@]}" psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -c "ALTER ROLE vb_app PASSWORD '$APP'"
(cd "$ROOT/apps/api" && NODE_ENV=test VBX_EV_PORT=$PORT VBX_EV_SOCKET=$D VBX_EV_APP_PASSWORD=$APP bun --no-env-file test/follows.integration.ts)
