#!/usr/bin/env bash
# Round-trip test for docs/database/rollback/0007_financial_integrity.down.sql.draft.txt on a DISPOSABLE, EMPTY cluster:
#   build 0001-0006 -> F6; apply 0007 -> F7; load fixture; roll back -> must equal F6; re-apply -> must equal F7.
# Usage: PGHOST=/tmp PGPORT=55451 ./test-rollback-0007.sh
set -euo pipefail
case "${PGHOST:-}" in /*|localhost|127.0.0.1) ;; *) echo "refusing: PGHOST must be local" >&2; exit 2;; esac
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; DOWN="$ROOT/docs/database/rollback/0007_financial_integrity.down.sql.draft.txt"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
FP(){ P supabase_admin -At -f "$HERE/fingerprint.sql" | python3 -c "import json,sys;d=json.load(sys.stdin);print(' '.join(k+'='+v['md5'] for k,v in sorted(d.items())))"; }
apply7(){ sha=$(sha256sum "$ROOT/apps/api/db/migrations/0007_financial_integrity.sql" | cut -c1-64)
  { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"; cat "$ROOT/apps/api/db/migrations/0007_financial_integrity.sql"; echo
    echo "INSERT INTO voxbazaar.schema_migrations (id, name, sha256) VALUES ('0007', '0007_financial_integrity.sql', '$sha'); COMMIT;"; } | P vb_migrator -f - >/dev/null; }
"$HERE/build-local-replica.sh" 0006 >/dev/null
F6=$(FP); echo "after 0001-0006       $F6"
apply7; F7=$(FP); echo "after 0007            $F7"
P vb_app -f "$ROOT/docs/database/audit/validation/00_fixture.sql"
P vb_migrator -f "$DOWN"; R6=$(FP); echo "after 0007 down       $R6"
echo "rows kept: products=$(P vb_app -At -c 'select count(*) from products') shops=$(P vb_app -At -c 'select count(*) from shops')"
second=$(P vb_migrator -f "$DOWN" 2>&1 || true); echo "second rollback: $(grep -o 'VBX_ROLLBACK_REFUSED[^"]*' <<<"$second" | head -1)"
apply7; R7=$(FP); echo "after 0007 re-applied $R7"
ok=0
[ "$F6" = "$R6" ] && echo "PASS R01 rollback returns exactly to the post-0006 schema" || { echo "FAIL R01"; ok=1; }
[ "$F7" = "$R7" ] && echo "PASS R02 re-apply returns exactly to the full 0007 schema" || { echo "FAIL R02"; ok=1; }
[ "$F6" != "$F7" ] && echo "PASS R03 0007 changes the fingerprint (the test is not vacuous)" || { echo "FAIL R03"; ok=1; }
exit $ok
