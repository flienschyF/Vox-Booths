#!/usr/bin/env bash
# Rehearsal of the 0017 and 0018 reverse scripts on a DISPOSABLE local PostgreSQL cluster (server from a Docker image, so pg_dump
# matches the server). Steps: build 0001-0016 and dump the schema; apply 0017-0018 and dump again; reverse 0018 then 0017 and
# confirm the schema dump is IDENTICAL to the 0016 one; apply 0017-0018 again, confirm it equals the first 0018 dump, run the
# follows integration checks. No hosted credentials are read.
#   VBX_PG_IMAGE=postgres:17.11 PGBIN=/usr/lib/postgresql/16/bin bash docs/database/audit/tools/rehearse-reverse-0017-0018.sh
# PGBIN gives the CLIENT binaries (psql, pg_isready). VBX_PG_IMAGE is required.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"; B=${PGBIN:-/usr/lib/postgresql/16/bin}
: "${VBX_PG_IMAGE:?set VBX_PG_IMAGE, e.g. postgres:17.11}"
for v in DATABASE_URL MIGRATION_DATABASE_URL PGHOST PGPORT PGSERVICE PGPASSWORD; do [ -n "${!v:-}" ] && { echo "refusing: $v is set"; exit 2; }; done
D=$(mktemp -d); PORT=$((57000 + RANDOM % 1000)); APP=$(openssl rand -hex 24); TOK=$(openssl rand -hex 16); CN="vbx-rehearse-$$"
cleanup(){ docker rm -f "$CN" >/dev/null 2>&1 || true; rm -rf "$D"; }
trap cleanup EXIT
chmod 777 "$D"
docker run -d --name "$CN" --network host --user postgres -v "$D:$D" --entrypoint bash "$VBX_PG_IMAGE" -c "set -e
  P=\$(dirname \$(ls /usr/lib/postgresql/*/bin/postgres | tail -1))
  \$P/initdb -D $D/pg -U supabase_admin -A trust >/dev/null
  printf 'host all all 127.0.0.1/32 scram-sha-256\n' >> $D/pg/pg_hba.conf
  exec \$P/postgres -D $D/pg -p $PORT -k $D -c listen_addresses=127.0.0.1 -c cluster_name=vbx-follows-verify" >/dev/null
for _ in $(seq 1 60); do "$B/pg_isready" -q -h "$D" -p "$PORT" && break; sleep 1; done
"$B/pg_isready" -q -h "$D" -p "$PORT" || { echo "server container did not start"; docker logs "$CN" 2>&1 | tail -20; exit 1; }
E=(env PATH="$B:$PATH" PGHOST="$D" PGPORT=$PORT VB_DISPOSABLE_TOKEN=$TOK)
PSQL(){ "${E[@]}" psql -X -q -v ON_ERROR_STOP=1 "$@"; }
BUILD(){ "${E[@]}" bash "$ROOT/docs/database/audit/tools/build-local-replica.sh" "$@" | grep -E '^applied 00(1[5-8])' || true; }
# Schema-only dump of voxbazaar with the server's own pg_dump (includes ACLs); the random \restrict token lines are dropped.
DUMP(){ docker exec "$CN" pg_dump -h "$D" -p "$PORT" -U supabase_admin -d postgres -s -n voxbazaar | grep -vE '^\\(un)?restrict '; }
IDS(){ PSQL -At -U supabase_admin -d postgres -c "select string_agg(id, ',' order by id) from voxbazaar.schema_migrations" | tail -c 100; }
RB(){ { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"; cat "$ROOT/docs/database/rollback/$1.down.sql.draft.txt"; echo "COMMIT;"; } | PSQL -U vb_migrator -d postgres; }
PSQL -At -U supabase_admin -d postgres -c "select 'server :: ' || version()"
echo "commit $(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
echo "== step 1: build 0001-0016, dump"
"${E[@]}" bash "$ROOT/docs/database/audit/tools/build-local-replica.sh" 0016 | grep -E '^applied 0016'
DUMP > "$D/at0016.sql"; echo "0016 dump: $(wc -l < "$D/at0016.sql") lines, sha256 $(sha256sum "$D/at0016.sql" | cut -c1-16); migrations: $(IDS)"
echo "== step 2: apply 0017-0018, dump"
BUILD --continue
DUMP > "$D/at0018.sql"; echo "0018 dump: $(wc -l < "$D/at0018.sql") lines, sha256 $(sha256sum "$D/at0018.sql" | cut -c1-16)"
cmp -s "$D/at0016.sql" "$D/at0018.sql" && { echo "FAIL 0017-0018 changed nothing"; exit 1; } || echo "PASS the dump differs between 0016 and 0018"
echo "== step 3: reverse out of order is refused"
OUT=$(RB 0017_shop_store_hours 2>&1 || true)
grep -q 'VBX_ROLLBACK_REFUSED: 0017 is not the latest applied migration' <<<"$OUT" && echo "PASS 0017 reverse refused while 0018 is applied" || { echo "FAIL 0017 reverse not refused: $OUT"; exit 1; }
echo "== step 4: reverse 0018 then 0017"
RB 0018_follows_and_reminders && echo "PASS 0018 reversed"; echo "migrations: $(IDS)"
RB 0017_shop_store_hours && echo "PASS 0017 reversed"; echo "migrations: $(IDS)"
DUMP > "$D/back0016.sql"
cmp -s "$D/at0016.sql" "$D/back0016.sql" && echo "PASS reverse restored the exact 0016 schema dump" || { echo "FAIL schema differs from 0016:"; diff "$D/at0016.sql" "$D/back0016.sql" | head -40; exit 1; }
echo "== step 5: apply 0017-0018 again"
BUILD --continue
DUMP > "$D/again0018.sql"
cmp -s "$D/at0018.sql" "$D/again0018.sql" && echo "PASS second forward reproduces the first 0018 dump exactly" || { echo "FAIL second forward differs:"; diff "$D/at0018.sql" "$D/again0018.sql" | head -40; exit 1; }
echo "migrations: $(IDS)"
PSQL -U supabase_admin -d postgres -c "ALTER ROLE vb_app PASSWORD '$APP'"
echo "== step 6: follows integration checks after reverse and forward again"
(cd "$ROOT/apps/api" && NODE_ENV=test VBX_EV_PORT=$PORT VBX_EV_SOCKET=$D VBX_EV_APP_PASSWORD=$APP bun --no-env-file test/follows.integration.ts)
echo "REHEARSAL PASS"
