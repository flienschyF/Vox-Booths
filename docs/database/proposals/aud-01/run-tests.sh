#!/usr/bin/env bash
# AUD-01 proposal regression tests on a NEW, EMPTY, local throwaway cluster. Never Supabase.
# Usage: PGHOST=/tmp PGPORT=55453 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) ./run-tests.sh
# Steps: build 0001-0007 (enrolls the cluster) -> existing accounts written with today's privileges -> show the hole
# -> draft refuses to apply over a cross-tenant shop_id -> draft applies over valid data -> 49 cases -> concurrency
# -> the PR #61 validation suite again (S14 must now be denied).
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; AUDIT="$ROOT/docs/database/audit"
DRAFT="$HERE/0008_user_privilege_hardening.sql.draft.txt"
"$AUDIT/tools/build-local-replica.sh" >/dev/null || exit 2      # refuses anything but a pristine local cluster
. "$AUDIT/tools/lib/disposable-guard.sh"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
apply_draft(){ { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"
  echo "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';"; cat "$DRAFT"; echo; echo "COMMIT;"; } | P vb_migrator -f - 2>&1; }
ok=0; pass(){ echo "PASS $*"; }; failc(){ echo "FAIL $*"; ok=1; }
P vb_app -f "$HERE/tests/00_existing_users.sql"
P vb_app -f "$AUDIT/validation/00_fixture.sql"
# The PR #61 probe fixture stores the placeholder hash 'x'; real accounts always hold argon2id hashes (Bun.password).
P vb_app -c "UPDATE users SET password_hash = '\$argon2id\$v=19\$m=65536,t=2,p=1\$c3ludGhldGlj\$Zml4dHVyZQ' WHERE id LIKE 'val\_%'"
echo "== Before 0008 (today's privileges)"
out=$(P vb_app -At -c "BEGIN; UPDATE users SET role = 'admin', staff_role = 'super_admin' WHERE id = 'aud_buyer' RETURNING role || '/' || staff_role; ROLLBACK;" 2>&1)
[ "$out" = "admin/super_admin" ] && echo "INFO H01 today vb_app can make a buyer Super Admin with one UPDATE" || failc "H01 $out"
P vb_app -c "UPDATE users SET shop_id = 'aud_shop_b' WHERE id = 'aud_seller_a'"
echo "INFO H02 today vb_app can point seller A at seller B's shop (requireSeller would then open shop B to seller A)"
out=$(apply_draft); grep -q 'users_shop_owned_fk' <<<"$out" && pass "M01 draft refuses to apply while a user points at a shop they do not own (nothing applied)" || failc "M01 $out"
[ "$(P vb_app -At -c "SELECT count(*) FROM pg_proc WHERE proname = 'become_seller'")" = 0 ] && pass "M02 failed apply left no objects behind" || failc M02
P vb_app -c "UPDATE users SET shop_id = 'aud_shop_a' WHERE id = 'aud_seller_a'"
out=$(apply_draft); [ -z "$out" ] && pass "M03 draft applies in one transaction over existing valid accounts" || { failc "M03 $out"; exit 1; }
echo "== After 0008"
pass=0; fail=0
for f in "$HERE"/tests/[A-Z][0-9][0-9].sql; do
  h=$(head -1 "$f"); id=$(basename "$f" .sql)
  role=$(sed -E 's/.*role=([a-z_]+).*/\1/' <<<"$h"); exp=$(sed -E 's/.*expect=([a-z]+).*/\1/' <<<"$h")
  frag=$(sed -nE 's/.*expect=error \(([^)]*)\).*/\1/p' <<<"$h")
  out=$(P "$role" -f "$f" 2>&1); rc=$?
  if { [ "$exp" = ok ] && [ $rc -eq 0 ]; } || { [ "$exp" = error ] && [ $rc -ne 0 ] && grep -q -- "$frag" <<<"$out"; }; then r=PASS; pass=$((pass+1)); else r=FAIL; fail=$((fail+1)); ok=1; fi
  msg=$(grep -m1 -E 'ERROR' <<<"$out" | sed -E 's/^psql:[^E]*//')
  printf '%s %s | %s\n    -> %s\n' "$r" "$id" "${h#-- $id | }" "${msg:-committed/rolled back without error}"
done
echo "# cases total=$((pass+fail)) pass=$pass fail=$fail"
echo "== L01 two Super Admins demote each other at the same moment"
dem(){ P vb_app -At -c "BEGIN; SELECT staff_role FROM voxbazaar.set_staff_role('$1', '$2', 'support'); SELECT pg_sleep(1.5); COMMIT; SELECT 'COMMITTED';" 2>&1 | grep -m1 -oE 'COMMITTED|VBX_[A-Z_]+|deadlock detected'; }
P vb_app -At -c "SELECT staff_role FROM voxbazaar.set_staff_role('aud_super_1', 'aud_super_off', 'support')" >/dev/null   # only two Super Admin rows remain
( dem aud_super_1 aud_super_2 > /tmp/aud01_l1 ) & sleep 0.2; ( dem aud_super_2 aud_super_1 > /tmp/aud01_l2 ) & wait
a=$(cat /tmp/aud01_l1); b=$(cat /tmp/aud01_l2); rm -f /tmp/aud01_l1 /tmp/aud01_l2
left=$(P vb_app -At -c "SELECT count(*) FROM users WHERE staff_role = 'super_admin' AND status = 'active'")
echo "    super_1 demotes super_2: $a | super_2 demotes super_1: $b | active Super Admins left: $left"
[ "$left" = 1 ] && [ "$(printf '%s\n%s\n' "$a" "$b" | grep -c COMMITTED)" = 1 ] && ! grep -q deadlock <<<"$a$b" &&
  pass "L01 exactly one demotion committed, no deadlock, one Super Admin remains" || failc "L01"
echo "== PR #61 validation suite after 0008 (S14 documented the hole and must now be denied)"
val=$("$AUDIT/tools/run-validation.sh" 2>&1); grep -E '^(PASS|FAIL) ' <<<"$val" | grep -v ' S14 ' | grep -c '^PASS' | xargs -I{} echo "    other probes passing: {} of 31"
grep -A1 ' S14 ' <<<"$val" | sed 's/^/    /'
grep -A1 ' S14 ' <<<"$val" | grep -q 'permission denied' && pass "V01 S14 is now denied" || failc "V01"
[ "$(grep -E '^(PASS|FAIL) ' <<<"$val" | grep -v ' S14 ' | grep -c '^PASS')" = 31 ] && pass "V02 the other 31 probes still pass" || failc "V02"
exit $ok
