#!/usr/bin/env bash
# Real-database checks for the Bazaar Day migrations 0015-0016 on a DISPOSABLE PostgreSQL cluster (17.11 expected;
# PGBIN overrides the binaries; VBX_PG_IMAGE=postgres:17.11 runs the server from that Docker image instead; the server version is printed
# first so the output proves which one ran). Never connects to anything else: own cluster "vbx-bazaar-verify", own socket directory,
# 127.0.0.1 only on a random high port with scram for vb_app, deleted at the end. No hosted credentials are read.
#   bash docs/database/audit/tools/verify-bazaar-day.sh        (from the repository root, at the commit under test)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"; B=${PGBIN:-$HOME/pg17.11/bin}
for v in DATABASE_URL MIGRATION_DATABASE_URL PGHOST PGPORT PGSERVICE PGPASSWORD; do [ -n "${!v:-}" ] && { echo "refusing: $v is set"; exit 2; }; done
D=$(mktemp -d); PORT=$((56000 + RANDOM % 1000)); APP=$(openssl rand -hex 24); TOK=$(openssl rand -hex 16)
# Server: by default the PGBIN binaries. With VBX_PG_IMAGE (e.g. postgres:17.11) the SERVER runs from that Docker image
# (host network, the same disposable directory, exact same settings) and the clients (psql, bun) stay on the host.
# The script must then run as a user that may use Docker; the container user postgres writes into the directory.
CN="vbx-bazaar-verify-$$"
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
    exec \$P/postgres -D $D/pg -p $PORT -k $D -c listen_addresses=127.0.0.1 -c cluster_name=vbx-bazaar-verify" >/dev/null
  for _ in $(seq 1 60); do "$B/pg_isready" -q -h "$D" -p "$PORT" && break; sleep 1; done
  "$B/pg_isready" -q -h "$D" -p "$PORT" || { echo "server container did not start"; docker logs "$CN" 2>&1 | tail -20; exit 1; }
else
  "$B/initdb" -D "$D/pg" -U supabase_admin -A trust >/dev/null
  printf "host all all 127.0.0.1/32 scram-sha-256\n" >> "$D/pg/pg_hba.conf"
  "$B/pg_ctl" -D "$D/pg" -o "-p $PORT -k $D -c listen_addresses=127.0.0.1 -c cluster_name=vbx-bazaar-verify" -l "$D/log" start >/dev/null
fi
E=(env PATH="$B:$PATH" PGHOST="$D" PGPORT=$PORT VB_DISPOSABLE_TOKEN=$TOK)
echo "commit $(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
PSQL(){ "${E[@]}" psql -X -q -v ON_ERROR_STOP=1 "$@"; }
# Catalog fingerprint of the voxbazaar schema: relations (kind, RLS flag, ACL), column ACLs, functions (+ACL), policies, triggers.
FP(){ PSQL -At -U supabase_admin -d postgres -c "select md5(string_agg(x, E'\n' order by x)) || ' (' || count(*) || ' catalog entries)' from (
    select 'rel ' || c.relname || ' ' || c.relkind::text || ' ' || c.relrowsecurity::text || ' ' || coalesce(c.relacl::text, '') as x from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'voxbazaar'
    union all select 'col ' || a.attrelid::regclass || '.' || a.attname || ' ' || a.attacl::text from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'voxbazaar' and a.attacl is not null
    union all select 'fn ' || p.oid::regprocedure::text || ' ' || p.prosecdef::text || ' ' || coalesce(p.proacl::text, '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'voxbazaar'
    union all select 'pol ' || polrelid::regclass::text || ' ' || polname || ' ' || polcmd::text from pg_policy
    union all select 'trg ' || tgrelid::regclass::text || ' ' || tgname from pg_trigger where not tgisinternal and tgrelid::regclass::text like 'voxbazaar.%') t"; }
RB(){ { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"; cat "$ROOT/docs/database/rollback/$1.down.sql.draft.txt"; echo "COMMIT;"; } | PSQL -U vb_migrator -d postgres; }
TESTS(){ (cd "$ROOT/apps/api" && VBX_EV_PORT=$PORT VBX_EV_SOCKET=$D VBX_EV_APP_PASSWORD=$APP bun --no-env-file test/bazaar-day.integration.ts); }
PSQLQ(){ PSQL -At -U supabase_admin -d postgres "$@"; }

echo "== step 1: build 0001-0014, fingerprint (state before Bazaar Day)"
"${E[@]}" bash "$ROOT/docs/database/audit/tools/build-local-replica.sh" 0014 | grep -E '^applied 0014'
FP0=$(FP); echo "fingerprint at 0014: $FP0"
echo "== step 2: FORWARD, apply 0015-0016"
"${E[@]}" bash "$ROOT/docs/database/audit/tools/build-local-replica.sh" --continue | grep -E '^applied 001[5-6]'
FP1=$(FP); echo "fingerprint at 0016: $FP1"
PSQL -U supabase_admin -d postgres -c "ALTER ROLE vb_app PASSWORD '$APP'"
echo "== step 3: integration checks, first pass"
TESTS
echo "== step 4: REVERSE; the reverse scripts refuse while data exists, then run once it is exported (here: truncated)"
OUT=$(RB 0016_event_booths_and_claims 2>&1 || true)
if grep -q 'VBX_ROLLBACK_REFUSED: booths exist' <<<"$OUT"; then echo "PASS 0016 reverse refused while booths exist"; else echo "FAIL 0016 reverse was not refused: $OUT"; exit 1; fi
PSQLQ -c "TRUNCATE voxbazaar.event_booth_status_history, voxbazaar.event_booths"
RB 0016_event_booths_and_claims && echo "PASS 0016 reversed"
OUT=$(RB 0015_bazaar_events 2>&1 || true)
if grep -q 'VBX_ROLLBACK_REFUSED: Bazaar Days exist' <<<"$OUT"; then echo "PASS 0015 reverse refused while Bazaar Days exist"; else echo "FAIL 0015 reverse was not refused: $OUT"; exit 1; fi
PSQLQ -c "TRUNCATE voxbazaar.bazaar_event_status_history, voxbazaar.bazaar_events CASCADE"
RB 0015_bazaar_events && echo "PASS 0015 reversed"
echo "migrations left: $(PSQLQ -c "select string_agg(id, ',' order by id) from voxbazaar.schema_migrations" | tail -c 60)"
FP2=$(FP); echo "fingerprint after reverse: $FP2"
[ "$FP2" = "$FP0" ] && echo "PASS reverse restored the exact 0014 catalog state" || { echo "FAIL reverse differs from the 0014 state"; exit 1; }
echo "== step 5: FORWARD AGAIN"
"${E[@]}" bash "$ROOT/docs/database/audit/tools/build-local-replica.sh" --continue | grep -E '^applied 001[5-6]'
FP3=$(FP); echo "fingerprint at 0016 again: $FP3"
[ "$FP3" = "$FP1" ] && echo "PASS second forward reproduces the first forward exactly" || { echo "FAIL second forward differs"; exit 1; }
PSQL -U supabase_admin -d postgres -c "ALTER ROLE vb_app PASSWORD '$APP'"
echo "== step 6: integration checks, second pass (after reverse and forward again)"
TESTS
