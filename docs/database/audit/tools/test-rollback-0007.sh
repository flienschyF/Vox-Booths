#!/usr/bin/env bash
# Round-trip test for docs/database/rollback/0007_financial_integrity.down.sql.draft.txt on a DISPOSABLE, EMPTY cluster:
#   build 0001-0006 -> F6; apply 0007 -> F7; load fixture; roll back -> must equal F6; re-apply -> must equal F7.
# Usage: PGHOST=/tmp PGPORT=55451 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) ./test-rollback-0007.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; DOWN="$ROOT/docs/database/rollback/0007_financial_integrity.down.sql.draft.txt"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
FP(){ P supabase_admin -At -f "$HERE/fingerprint.sql" | python3 -c "import json,sys;d=json.load(sys.stdin);print(' '.join(k+'='+v['md5'] for k,v in sorted(d.items())))"; }
apply7(){ sha=$(sha256sum "$ROOT/apps/api/db/migrations/0007_financial_integrity.sql" | cut -c1-64)
  { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"; cat "$ROOT/apps/api/db/migrations/0007_financial_integrity.sql"; echo
    echo "INSERT INTO voxbazaar.schema_migrations (id, name, sha256) VALUES ('0007', '0007_financial_integrity.sql', '$sha'); COMMIT;"; } | P vb_migrator -f - >/dev/null; }
"$HERE/build-local-replica.sh" 0006 >/dev/null   # enrolls the empty cluster (refuses anything else)
. "$HERE/lib/disposable-guard.sh"
F6=$(FP); echo "after 0001-0006       $F6"
apply7; F7=$(FP); echo "after 0007            $F7"
P vb_app -f "$ROOT/docs/database/audit/validation/00_fixture.sql"
ok=0
refused(){ local label=$1; shift; local out; out=$("$@" 2>&1) && { echo "FAIL $label: rollback was NOT refused"; ok=1; return; }
  echo "PASS $label: $(grep -m1 -oE 'VBX_ROLLBACK_REFUSED[^"]*|permission denied[^"]*' <<<"$out")"; }
# G1-G4 negative checks first; each must leave the schema untouched.
refused "R10 wrong login (vb_app)" P vb_app -f "$DOWN"
P vb_migrator -c "BEGIN; SET LOCAL ROLE vb_owner; UPDATE voxbazaar.schema_migrations SET sha256 = repeat('0', 64) WHERE id = '0003'; COMMIT;"
refused "R11 tampered checksum of 0003" P vb_migrator -f "$DOWN"
P vb_migrator -c "BEGIN; SET LOCAL ROLE vb_owner; UPDATE voxbazaar.schema_migrations SET sha256 = '40c6362c15821c593716981f5a15f37ba6a0413bec92054e9e7017007745e7dd' WHERE id = '0003'; COMMIT;"
psql -X -d postgres -q -U vb_migrator -c "SELECT pg_advisory_lock(198616, 3001), pg_sleep(4)" >/dev/null & LOCKER=$!; sleep 1
refused "R12 migration lock held by another migrator" P vb_migrator -f "$DOWN"; wait $LOCKER
P vb_migrator -c "BEGIN; SET LOCAL ROLE vb_owner; ALTER TABLE voxbazaar.refunds DROP CONSTRAINT refunds_actor_present; COMMIT;"
refused "R13 0007 object missing (drift)" P vb_migrator -f "$DOWN"
P vb_migrator -c "BEGIN; SET LOCAL ROLE vb_owner; ALTER TABLE voxbazaar.refunds ADD CONSTRAINT refunds_actor_present CHECK (length(btrim(actor)) > 0); COMMIT;"
[ "$(FP)" = "$F7" ] && echo "PASS R14 refused attempts left the 0007 schema unchanged" || { echo "FAIL R14"; ok=1; }
P vb_migrator -f "$DOWN"; R6=$(FP); echo "after 0007 down       $R6"
echo "rows kept: products=$(P vb_app -At -c 'select count(*) from products') shops=$(P vb_app -At -c 'select count(*) from shops')"
refused "R15 second rollback (0007 no longer latest)" P vb_migrator -f "$DOWN"
apply7; R7=$(FP); echo "after 0007 re-applied $R7"
[ "$F6" = "$R6" ] && echo "PASS R01 rollback returns exactly to the post-0006 schema" || { echo "FAIL R01"; ok=1; }
[ "$F7" = "$R7" ] && echo "PASS R02 re-apply returns exactly to the full 0007 schema" || { echo "FAIL R02"; ok=1; }
[ "$F6" != "$F7" ] && echo "PASS R03 0007 changes the fingerprint (the test is not vacuous)" || { echo "FAIL R03"; ok=1; }
exit $ok
