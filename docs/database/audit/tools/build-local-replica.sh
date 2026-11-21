#!/usr/bin/env bash
# Builds the voxbazaar schema on a DISPOSABLE local PostgreSQL cluster the same way apply-hosted.ts does on Supabase:
# bootstrap roles (apps/api/db/bootstrap/roles.sql, run as "postgres" like on Supabase), history table, then each
# migration in one transaction under SET LOCAL ROLE vb_owner, with its manifest SHA-256 recorded and verified.
# Prerequisite: an empty cluster created with `initdb -U supabase_admin -A trust`, listening on PGHOST/PGPORT.
# Usage: PGHOST=/tmp PGPORT=55450 VB_DISPOSABLE_TOKEN=<32 hex> ./build-local-replica.sh [last_id]   (default: all)
# The cluster is enrolled with that token (tools/lib/disposable-guard.sh); every other script then requires it.
set -euo pipefail
VB_GUARD_MODE=enroll . "$(cd "$(dirname "$0")" && pwd)/lib/disposable-guard.sh"
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; MIG="$ROOT/apps/api/db/migrations"
LAST="${1:-9999}"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
P supabase_admin -f "$HERE/local-replica/01_platform_roles.sql"
P postgres -f "$ROOT/apps/api/db/bootstrap/roles.sql"
P vb_migrator -f "$HERE/local-replica/02_init_history.sql"
python3 -c "import json,sys;[print(m['id'],m['name'],m['sha256']) for m in json.load(open(sys.argv[1]))]" "$MIG/manifest.json" |
while read -r id name sha; do
  [ "$id" \> "$LAST" ] && break
  actual=$(sha256sum "$MIG/$name" | cut -c1-64)
  [ "$actual" = "$sha" ] || { echo "SHA-256 mismatch for $name" >&2; exit 1; }
  { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"
    echo "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';"
    cat "$MIG/$name"; echo
    echo "INSERT INTO voxbazaar.schema_migrations (id, name, sha256) VALUES ('$id', '$name', '$sha'); COMMIT;"; } |
    P vb_migrator -f - >/dev/null
  echo "applied $id $name"
done
