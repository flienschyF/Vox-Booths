#!/usr/bin/env bash
# Builds the voxbazaar schema on a DISPOSABLE local PostgreSQL cluster the same way apply-hosted.ts does on Supabase:
# bootstrap roles (apps/api/db/bootstrap/roles.sql, run as "postgres" like on Supabase), pgcrypto (bootstrap/extensions.sql),
# history table, then each migration in one transaction under SET LOCAL ROLE vb_owner, with its manifest SHA-256 recorded
# and verified.
# Prerequisite: an empty cluster created with `initdb -U supabase_admin -A trust`, listening on PGHOST/PGPORT.
# Usage: PGHOST=/tmp PGPORT=55450 VB_DISPOSABLE_TOKEN=<32 hex> ./build-local-replica.sh [last_id]   (default: all)
#        ... ./build-local-replica.sh --continue [last_id]   (already enrolled replica: apply the remaining migrations)
# The cluster is enrolled with that token (tools/lib/disposable-guard.sh); every other script then requires it.
# Migrations PR 0008-0013: 0010 and 0011 refuse until a Super Admin has a second factor and a canary reset mail was
# delivered. Before 0010 this script runs those operator steps with synthetic values (tools/local-operator-steps.sh),
# as docs/database/migrations/OPERATOR_STEPS_0008_0013.md describes. Load data that vb_app writes directly (e.g. the
# validation fixture) before 0010: build with last_id 0007, load it, then --continue.
set -euo pipefail
CONTINUE=0; [ "${1:-}" = --continue ] && { CONTINUE=1; shift; }
if [ $CONTINUE = 1 ]; then . "$(cd "$(dirname "$0")" && pwd)/lib/disposable-guard.sh"
else VB_GUARD_MODE=enroll . "$(cd "$(dirname "$0")" && pwd)/lib/disposable-guard.sh"; fi
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; MIG="$ROOT/apps/api/db/migrations"
LAST="${1:-9999}"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
if [ $CONTINUE = 0 ]; then
  P supabase_admin -f "$HERE/local-replica/01_platform_roles.sql"
  P postgres -f "$ROOT/apps/api/db/bootstrap/roles.sql"
  P postgres -f "$ROOT/apps/api/db/bootstrap/extensions.sql"
  P vb_migrator -f "$HERE/local-replica/02_init_history.sql"
fi
DONE=$(P supabase_admin -At -c "SELECT coalesce(max(id), '0000') FROM voxbazaar.schema_migrations")
python3 -c "import json,sys;[print(m['id'],m['name'],m['sha256']) for m in json.load(open(sys.argv[1]))]" "$MIG/manifest.json" |
while read -r id name sha; do
  [ "$id" \> "$LAST" ] && break
  [ "$id" \> "$DONE" ] || continue
  [ "$id" = 0010 ] && "$HERE/local-operator-steps.sh" </dev/null
  actual=$(sha256sum "$MIG/$name" | cut -c1-64)
  [ "$actual" = "$sha" ] || { echo "SHA-256 mismatch for $name" >&2; exit 1; }
  { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"
    echo "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';"
    cat "$MIG/$name"; echo
    echo "INSERT INTO voxbazaar.schema_migrations (id, name, sha256) VALUES ('$id', '$name', '$sha'); COMMIT;"; } |
    P vb_migrator -f - >/dev/null
  echo "applied $id $name"
done
