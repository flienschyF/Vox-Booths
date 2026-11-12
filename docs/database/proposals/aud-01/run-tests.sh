#!/usr/bin/env bash
# AUD-01 proposal (revision 2) regression tests on a NEW, EMPTY, local throwaway cluster. Never Supabase.
# Usage: PGHOST=/tmp PGPORT=55453 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) ./run-tests.sh
# Needs psql (PostgreSQL 16/17 with the pgcrypto contrib module) and python3 (independent TOTP check).
# Stages: baseline 0001-0007 with existing accounts -> 0008a (additive) -> staff enroll their second factor ->
#         stage-A cases (legacy API still works + new functions) -> 0008b (revocation) -> stage-B cases -> concurrency
#         -> PR #61 validation probes.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; AUDIT="$ROOT/docs/database/audit"
A_DRAFT="$HERE/0008a_staff_identity_additive.sql.draft.txt"; B_DRAFT="$HERE/0008b_revoke_direct_user_writes.sql.draft.txt"
"$AUDIT/tools/build-local-replica.sh" >/dev/null || exit 2      # enrolls a pristine local cluster, refuses anything else
. "$AUDIT/tools/lib/disposable-guard.sh"                          # verified once here; later steps add schema "extensions"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
apply(){ { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"
  echo "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';"; cat "$1"; echo; echo "COMMIT;"; } | P vb_migrator -f - 2>&1; }
ok=0; pass(){ echo "PASS $*"; }; failc(){ echo "FAIL $*"; ok=1; }
pytotp(){ python3 -c 'import base64,hmac,struct,sys,time
k=base64.b32decode(sys.argv[1]+"="*(-len(sys.argv[1])%8)); c=int(time.time()//30)+int(sys.argv[2])
h=hmac.new(k,struct.pack(">Q",c),"sha1").digest(); o=h[19]&15
print("%06d"%((struct.unpack(">I",h[o:o+4])[0]&0x7fffffff)%1000000))' "$1" "$2"; }

P vb_app -f "$HERE/tests/00_existing_users.sql"
P vb_app -f "$AUDIT/validation/00_fixture.sql"
P vb_app -c "UPDATE users SET password_hash = '\$argon2id\$v=19\$m=65536,t=2,p=1\$c3ludGhldGlj\$Zml4dHVyZQ' WHERE id LIKE 'val\_%'"
echo "== Before 0008 (today's privileges)"
out=$(P vb_app -At -c "BEGIN; UPDATE users SET role = 'admin', staff_role = 'super_admin' WHERE id = 'aud_buyer' RETURNING role || '/' || staff_role; ROLLBACK;" 2>&1)
[ "$out" = "admin/super_admin" ] && echo "INFO H01 today vb_app can make a buyer Super Admin with one UPDATE" || failc "H01 $out"
P vb_app -c "UPDATE users SET shop_id = 'aud_shop_b' WHERE id = 'aud_seller_a'"
echo "INFO H02 today vb_app can point seller A at seller B's shop (requireSeller would then open shop B to seller A)"

echo "== Stage 1: 0008a (additive)"
out=$(apply "$A_DRAFT"); grep -q 'VBX_PREREQUISITE: pgcrypto' <<<"$out" && pass "M00 0008a refuses without pgcrypto in schema extensions" || failc "M00 $out"
# Supabase layout: pgcrypto lives in schema "extensions". Granting USAGE to vb_owner is an operator prerequisite on Supabase.
P supabase_admin -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions; GRANT USAGE ON SCHEMA extensions TO vb_owner;"
P supabase_admin -f "$HERE/tests/totp_helper.sql"
vec=$(P supabase_admin -At -c "SELECT string_agg(vbx_test.hotp(convert_to('12345678901234567890','UTF8'), t/30, 8), ',' ORDER BY t)
  FROM unnest(ARRAY[59,1111111109,1111111111,1234567890,2000000000,20000000000]::bigint[]) t")
[ "$vec" = "94287082,07081804,14050471,89005924,69279037,65353130" ] && pass "T00 test TOTP helper matches the RFC 6238 SHA-1 vectors" || failc "T00 $vec"
out=$(apply "$A_DRAFT"); grep -q 'users_shop_owned_fk' <<<"$out" && pass "M01 0008a refuses to apply while a user points at a shop they do not own" || failc "M01 $out"
[ "$(P vb_app -At -c "SELECT count(*) FROM pg_proc WHERE proname = 'staff_actor'")" = 0 ] && pass "M02 the refused apply left nothing behind" || failc M02
P vb_app -c "UPDATE users SET shop_id = 'aud_shop_a' WHERE id = 'aud_seller_a'"
out=$(apply "$A_DRAFT"); [ -z "$out" ] && pass "M03 0008a applies in one transaction over existing valid accounts" || { failc "M03 $out"; exit 1; }
vec=$(P supabase_admin -At -c "SELECT voxbazaar.totp_at(convert_to('12345678901234567890','UTF8'), 1) || ',' || voxbazaar.base32(convert_to('12345678901234567890','UTF8'))")
[ "$vec" = "287082,GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" ] && pass "T01 draft totp_at and base32 match RFC 6238 (step 1 = 287082) and RFC 4648" || failc "T01 $vec"
out=$(apply "$B_DRAFT"); grep -q 'VBX_PREREQUISITE: no active Super Admin has confirmed' <<<"$out" && pass "M04 0008b refuses while no Super Admin has a confirmed second factor" || failc "M04 $out"

echo "== Transition: existing staff enroll a second factor (operator link -> staff confirms with their authenticator)"
for u in aud_super_1 aud_super_2 aud_support aud_moderator; do
  enr=$(P vb_migrator -At -c "SET ROLE vb_owner; SELECT voxbazaar.operator_issue_staff_enrollment('$u')")
  sec=$(P vb_app -At -c "SELECT secret_base32 FROM voxbazaar.staff_mfa_begin('$enr')")
  P vb_app -c "INSERT INTO vbx_test.secrets VALUES ('$u', '$sec')"
  conf=$(P vb_app -At -c "SELECT voxbazaar.staff_mfa_confirm('$enr', '$(pytotp "$sec" -1)')")
  [ "$conf" = t ] && echo "    $u enrolled (confirmed with an independently computed code)" || failc "enroll $u: $conf"
done
[ "$(pytotp "$sec" 0)" = "$(P vb_app -At -c "SELECT vbx_test.code('aud_moderator', 0)")" ] && pass "T02 SQL test helper and Python hmac compute the same code" || failc T02

run_cases(){ local stage=$1 pass=0 fail=0
  for f in "$HERE"/tests/[A-Z][0-9][0-9].sql; do
    h=$(head -1 "$f"); id=$(basename "$f" .sql); st=$(sed -E 's/.*stage=([AB]+).*/\1/' <<<"$h")
    [[ "$st" == *"$stage"* ]] || continue
    role=$(sed -E 's/.*role=([a-z_]+).*/\1/' <<<"$h"); exp=$(sed -E 's/.*expect=([a-z]+).*/\1/' <<<"$h")
    frag=$(sed -nE 's/.*expect=error \(([^)]*)\).*/\1/p' <<<"$h")
    out=$(P "$role" -f "$f" 2>&1); rc=$?
    if { [ "$exp" = ok ] && [ $rc -eq 0 ] && ! grep -q 'CHECK FAILED' <<<"$out"; } ||
       { [ "$exp" = error ] && [ $rc -ne 0 ] && grep -q -- "$frag" <<<"$out"; }; then r=PASS; pass=$((pass+1)); else r=FAIL; fail=$((fail+1)); ok=1; fi
    msg=$(grep -E 'ERROR' <<<"$out" | tail -1 | sed -E 's/^psql:[^E]*//')
    [ "$exp" = ok ] && msg=""
    printf '%s %s/%s | %s\n%s' "$r" "$id" "$stage" "${h#-- $id | }" "${msg:+    -> $msg
}"
    [ $r = FAIL ] && sed 's/^/      | /' <<<"$out" | tail -5
  done
  echo "# stage $stage cases total=$((pass+fail)) pass=$pass fail=$fail"; }
echo "== Stage 1 cases (today's API and the new functions side by side)"
run_cases A

echo "== Stage 3: 0008b (revoke direct writes)"
out=$(apply "$B_DRAFT"); [ -z "$out" ] && pass "M05 0008b applies once every active staff member has a confirmed second factor" || { failc "M05 $out"; exit 1; }
echo "== Stage 3 cases"
run_cases B

echo "== L01 two Super Admins demote each other at the same moment (each with a real staff session)"
dem(){ printf '%s\n' "BEGIN;" "SELECT session_token AS t FROM voxbazaar.open_staff_session('$1', vbx_test.code('$1', 1)) \\gset" \
  "SELECT staff_role FROM voxbazaar.set_staff_role(:'t', '$2', 'support', 'concurrency test');" "SELECT pg_sleep(1.5);" "COMMIT;" "SELECT 'COMMITTED';" |
  P vb_app -At -f - 2>&1 | grep -m1 -oE 'COMMITTED|VBX_[A-Z_]+|deadlock detected'; }
( dem aud_super_1 aud_super_2 > /tmp/aud01_l1 ) & sleep 0.2; ( dem aud_super_2 aud_super_1 > /tmp/aud01_l2 ) & wait
a=$(cat /tmp/aud01_l1); b=$(cat /tmp/aud01_l2); rm -f /tmp/aud01_l1 /tmp/aud01_l2
left=$(P vb_app -At -c "SELECT count(*) FROM users WHERE staff_role = 'super_admin' AND status = 'active'")
echo "    super_1 demotes super_2: $a | super_2 demotes super_1: $b | active Super Admins left: $left"
[ "$left" = 1 ] && [ "$(printf '%s\n%s\n' "$a" "$b" | grep -c COMMITTED)" = 1 ] && ! grep -q deadlock <<<"$a$b" &&
  pass "L01 exactly one demotion committed, no deadlock, one Super Admin remains" || failc "L01"

echo "== PR #61 validation probes after 0008b"
vp=0; s14=""
for f in "$AUDIT"/validation/[SI][0-9][0-9].sql; do
  id=$(basename "$f" .sql); h=$(head -1 "$f"); out=$(P vb_app -f "$f" 2>&1); rc=$?
  frag=$(sed -nE 's/.*expect=error \(([^)]*)\).*/\1/p' <<<"$h")
  if [ "$id" = S14 ]; then s14=$(grep -m1 -o 'permission denied[^"]*' <<<"$out"); continue; fi
  if { grep -q 'expect=ok' <<<"$h" && [ $rc -eq 0 ]; } || { [ -n "$frag" ] && [ $rc -ne 0 ] && grep -q -- "$frag" <<<"$out"; }; then vp=$((vp+1)); else echo "    probe $id changed: $(grep -m1 ERROR <<<"$out")"; fi
done
[ -n "$s14" ] && pass "V01 S14 (vb_app changes users.role) is now denied: $s14" || failc "V01"
[ "$vp" = 31 ] && pass "V02 the other 31 PR #61 probes still pass" || failc "V02 only $vp of 31"
exit $ok
