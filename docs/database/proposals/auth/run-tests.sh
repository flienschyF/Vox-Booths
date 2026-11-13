#!/usr/bin/env bash
# Integrated local tests for the proposed 0008 (staff identity, AUD-01), 0009 (sessions, throttle, reset outbox) and
# 0010 (revocation), including their reverse drafts. NEW, EMPTY, local throwaway cluster only. Never Supabase.
# Usage: PGHOST=/tmp PGPORT=55456 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) ./run-tests.sh
# Needs psql (PostgreSQL 16/17 with the pgcrypto contrib module) and python3.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; AUDIT="$ROOT/docs/database/audit"; AUD01="$ROOT/docs/database/proposals/aud-01"
D8="$AUD01/0008_staff_identity_additive.sql.draft.txt"; D9="$HERE/0009_session_lineage_auth_hardening.sql.draft.txt"; D10="$HERE/0010_revoke_direct_auth_writes.sql.draft.txt"
U8="$AUD01/0008_staff_identity_additive.down.sql.draft.txt"; U9="$HERE/0009_session_lineage_auth_hardening.down.sql.draft.txt"; U10="$HERE/0010_revoke_direct_auth_writes.down.sql.draft.txt"
"$AUDIT/tools/build-local-replica.sh" >/dev/null || exit 2      # enrolls a pristine local cluster, refuses anything else
. "$AUDIT/tools/lib/disposable-guard.sh"                          # verified once; later steps add schema "extensions"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
apply(){ { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"
  echo "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';"; cat "$1"; echo; echo "COMMIT;"; } | P vb_migrator -f - 2>&1; }
FP(){ P supabase_admin -At -f "$AUDIT/tools/fingerprint.sql" | python3 -c "import json,sys;d=json.load(sys.stdin);print(' '.join(k+'='+v['md5'][:12] for k,v in sorted(d.items()) if k!='history'))"; }
ok=0; pass(){ echo "PASS $*"; }; failc(){ echo "FAIL $*"; ok=1; }
# Each session's full output is captured first (a reader that stops early would kill psql mid-transaction).
two(){ ( o=$(P vb_app -At -f - <<<"$1" 2>&1); grep -m1 -oE "$3" <<<"$o" > /tmp/vbx_c1 ) & sleep 0.3
       ( o=$(P vb_app -At -f - <<<"$2" 2>&1); grep -m1 -oE "$3" <<<"$o" > /tmp/vbx_c2 ) & wait; }
pytotp(){ python3 -c 'import base64,hmac,struct,sys,time
k=base64.b32decode(sys.argv[1]+"="*(-len(sys.argv[1])%8)); c=int(time.time()//30)+int(sys.argv[2])
h=hmac.new(k,struct.pack(">Q",c),"sha1").digest(); o=h[19]&15
print("%06d"%((struct.unpack(">I",h[o:o+4])[0]&0x7fffffff)%1000000))' "$1" "$2"; }
enroll_staff(){ for u in aud_super_1 aud_super_2 aud_support aud_moderator; do
  enr=$(P vb_migrator -At -c "SET ROLE vb_owner; SELECT voxbazaar.operator_issue_staff_enrollment('$u')")
  sec=$(P vb_app -At -c "SELECT secret_base32 FROM voxbazaar.staff_mfa_begin('$enr')")
  P supabase_admin -c "INSERT INTO vbx_test.secrets VALUES ('$u', '$sec') ON CONFLICT (user_id) DO UPDATE SET secret_base32 = excluded.secret_base32"
  [ "$(P vb_app -At -c "SELECT voxbazaar.staff_mfa_confirm('$enr', '$(pytotp "$sec" -1)')")" = t ] || failc "enroll $u"
done; }
run_cases(){ local stage=$1 dir=$2 pass=0 fail=0
  for f in "$dir"/[A-Z][0-9][0-9].sql; do
    h=$(head -1 "$f"); id=$(basename "$f" .sql); st=$(sed -E 's/.*stage=([AB]+).*/\1/' <<<"$h")
    [[ "$st" == *"$stage"* ]] || continue
    role=$(sed -E 's/.*role=([a-z_]+).*/\1/' <<<"$h"); exp=$(sed -E 's/.*expect=([a-z]+).*/\1/' <<<"$h")
    frag=$(sed -nE 's/.*expect=error \(([^)]*)\).*/\1/p' <<<"$h")
    out=$(P "$role" -f "$f" 2>&1); rc=$?
    if { [ "$exp" = ok ] && [ $rc -eq 0 ] && ! grep -q 'CHECK FAILED' <<<"$out"; } ||
       { [ "$exp" = error ] && [ $rc -ne 0 ] && grep -q -- "$frag" <<<"$out"; }; then r=PASS; pass=$((pass+1)); else r=FAIL; fail=$((fail+1)); ok=1; fi
    msg=""; [ "$exp" = error ] && msg=$(grep -E 'ERROR' <<<"$out" | tail -1 | sed -E 's/^psql:[^E]*//')
    printf '%s %s/%s | %s\n%s' "$r" "$id" "$stage" "${h#-- $id | }" "${msg:+    -> $msg
}"
    [ $r = FAIL ] && sed 's/^/      | /' <<<"$out" | tail -5
  done
  echo "# $(basename "$(dirname "$dir")") stage $stage: total=$((pass+fail)) pass=$pass fail=$fail"; }

echo "== Baseline 0001-0007 with existing accounts and sessions; operator creates vb_mailer"
P vb_app -f "$AUD01/tests/00_existing_users.sql"
P vb_app -f "$AUDIT/validation/00_fixture.sql"
P vb_app -c "UPDATE users SET password_hash = '\$argon2id\$v=19\$m=65536,t=2,p=1\$c3ludGhldGlj\$Zml4dHVyZQ' WHERE id LIKE 'val\_%'"
P supabase_admin -c "CREATE ROLE vb_mailer LOGIN NOINHERIT;"
F7=$(FP)
out=$(P vb_app -At -c "BEGIN; UPDATE users SET role = 'admin', staff_role = 'super_admin' WHERE id = 'aud_buyer' RETURNING role; ROLLBACK;" 2>&1)
[ "$out" = admin ] && echo "INFO H01 today vb_app can make a buyer Super Admin with one UPDATE" || failc "H01 $out"
out=$(P vb_app -At -c "BEGIN; INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_h', 'aud_super_1', 'h', now() + interval '100 years') RETURNING 'minted'; ROLLBACK;" 2>&1)
[ "$out" = minted ] && echo "INFO H03 today vb_app can mint a 100-year session for a Super Admin" || failc "H03 $out"

echo "== 0008 (staff identity, additive)"
out=$(apply "$D8"); grep -q 'VBX_PREREQUISITE: pgcrypto' <<<"$out" && pass "M00 0008 refuses without pgcrypto in schema extensions" || failc "M00 $out"
P supabase_admin -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions; GRANT USAGE ON SCHEMA extensions TO vb_owner;"
P supabase_admin -f "$AUD01/tests/totp_helper.sql"
P supabase_admin -c "GRANT USAGE ON SCHEMA vbx_test TO vb_mailer; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA vbx_test TO vb_mailer;"
vec=$(P supabase_admin -At -c "SELECT string_agg(vbx_test.hotp(convert_to('12345678901234567890','UTF8'), t/30, 8), ',' ORDER BY t)
  FROM unnest(ARRAY[59,1111111109,1111111111,1234567890,2000000000,20000000000]::bigint[]) t")
[ "$vec" = "94287082,07081804,14050471,89005924,69279037,65353130" ] && pass "T00 test TOTP helper matches the RFC 6238 SHA-1 vectors" || failc "T00 $vec"
P vb_app -c "UPDATE users SET shop_id = 'aud_shop_b' WHERE id = 'aud_seller_a'"
out=$(apply "$D8"); grep -q 'users_shop_owned_fk' <<<"$out" && pass "M01 0008 refuses while a user points at a shop they do not own" || failc "M01 $out"
P vb_app -c "UPDATE users SET shop_id = 'aud_shop_a' WHERE id = 'aud_seller_a'"
out=$(apply "$D8"); [ -z "$out" ] && pass "M02 0008 applies over existing valid accounts" || { failc "M02 $out"; exit 1; }
F8=$(FP)
vec=$(P supabase_admin -At -c "SELECT voxbazaar.totp_at(convert_to('12345678901234567890','UTF8'), 1) || ',' || voxbazaar.base32(convert_to('12345678901234567890','UTF8'))")
[ "$vec" = "287082,GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" ] && pass "T01 draft TOTP and base32 match RFC 6238 and RFC 4648" || failc "T01 $vec"

echo "== 0009 (sessions, throttle, reset outbox, additive)"
P supabase_admin -c "ALTER ROLE vb_mailer RENAME TO vb_mailer_tmp"
out=$(apply "$D9"); grep -q 'role vb_mailer must exist' <<<"$out" && pass "M03 0009 refuses until the operator has created vb_mailer" || failc "M03 $out"
P supabase_admin -c "ALTER ROLE vb_mailer_tmp RENAME TO vb_mailer"
out=$(apply "$D9"); [ -z "$out" ] && pass "M04 0009 applies over existing tokens (backfilled into sessions)" || { failc "M04 $out"; exit 1; }
F9=$(FP)
out=$(apply "$D10"); grep -q 'no active Super Admin has confirmed' <<<"$out" && pass "M05 0010 refuses while no Super Admin has a second factor" || failc "M05 $out"

echo "== Transition: existing staff enroll a second factor"
enroll_staff
[ "$(pytotp "$(P vb_app -At -c "SELECT secret_base32 FROM vbx_test.secrets WHERE user_id = 'aud_moderator'")" 0)" = "$(P vb_app -At -c "SELECT vbx_test.code('aud_moderator', 0)")" ] &&
  pass "T02 SQL test helper and Python hmac compute the same code" || failc T02

echo "== Stage A: after 0008 + 0009, before 0010 (legacy API and new functions side by side)"
run_cases A "$AUD01/tests"; run_cases A "$HERE/tests"
echo "== L19 control: the P1 race with today's statements (rotateRefresh vs revokeRefresh), before 0010"
P vb_app -c "INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_l19_old', 'aud_buyer', 'l19-old', now() + interval '30 days')"
two "BEGIN; UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'l19-old' AND revoked_at IS NULL RETURNING 'ROTATED'; SELECT pg_sleep(1.5); INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_l19_new', 'aud_buyer', 'l19-new', now() + interval '30 days'); COMMIT;" \
    "UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'l19-old' AND revoked_at IS NULL RETURNING 'LOGGEDOUT';" 'ROTATED|LOGGEDOUT' 2>/dev/null
survived=$(P vb_app -At -c "SELECT count(*) FROM refresh_tokens WHERE token_hash = 'l19-new' AND revoked_at IS NULL")
[ "$survived" = 1 ] && [ ! -s /tmp/vbx_c2 ] && echo "INFO L19 reproduced: the logout matched nothing and the token issued by the racing refresh is still valid" || failc "L19 survived=$survived c2=$(cat /tmp/vbx_c2)"

echo "== 0010 (revocation)"
out=$(apply "$D10"); [ -z "$out" ] && pass "M06 0010 applies once every active staff member has a second factor" || { failc "M06 $out"; exit 1; }
F10=$(FP)
echo "== Stage B: after 0010"
run_cases B "$AUD01/tests"; run_cases B "$HERE/tests"

echo "== Concurrency (two real sessions each)"

new_session(){ P vb_app -At -c "SELECT refresh_token FROM voxbazaar.issue_login_session('$1')"; }
T=$(new_session aud_buyer)
two "BEGIN; SELECT 'ROTATED:' || refresh_token FROM voxbazaar.rotate_login_session('$T'); SELECT pg_sleep(1.5); COMMIT;" \
    "SELECT 'LOGOUT:' || voxbazaar.logout_session('$T');" 'ROTATED:[0-9a-f]{64}|LOGOUT:(true|false)'
NEW=$(sed 's/ROTATED://' /tmp/vbx_c1); LOG=$(cat /tmp/vbx_c2)
left=$(P vb_app -At -c "SELECT count(*) FROM voxbazaar.rotate_login_session('$NEW')")
[ ${#NEW} = 64 ] && [ "$LOG" = LOGOUT:true ] && [ "$left" = 0 ] &&
  pass "L20 P1 race, refresh first: logout waits for the rotation, then also kills the token the refresh just issued" || failc "L20 new=${#NEW} $LOG left=$left"
T=$(new_session aud_buyer)
two "BEGIN; SELECT 'LOGOUT:' || voxbazaar.logout_session('$T'); SELECT pg_sleep(1.5); COMMIT;" \
    "SELECT 'ROTATED:' || count(*) FROM voxbazaar.rotate_login_session('$T');" 'ROTATED:[0-9]+|LOGOUT:(true|false)'
[ "$(cat /tmp/vbx_c1)" = LOGOUT:true ] && [ "$(cat /tmp/vbx_c2)" = ROTATED:0 ] &&
  pass "L21 P1 race, logout first: the waiting refresh gets nothing" || failc "L21 $(cat /tmp/vbx_c1) $(cat /tmp/vbx_c2)"
T=$(new_session aud_buyer)
two "BEGIN; SELECT 'ROTATED:' || refresh_token FROM voxbazaar.rotate_login_session('$T'); SELECT pg_sleep(1.5); COMMIT;" \
    "SELECT 'SECOND:' || count(*) FROM voxbazaar.rotate_login_session('$T');" 'ROTATED:[0-9a-f]{64}|SECOND:[0-9]+'
NEW=$(sed 's/ROTATED://' /tmp/vbx_c1); again=$(P vb_app -At -c "SELECT count(*) FROM voxbazaar.rotate_login_session('$NEW')")
[ ${#NEW} = 64 ] && [ "$(cat /tmp/vbx_c2)" = SECOND:0 ] && [ "$again" = 1 ] &&
  pass "L22 two tabs refresh the same token at once: one rotation, the other gets nothing, the session stays alive" || failc "L22 $(cat /tmp/vbx_c2) again=$again"
for i in 1 2 3 4; do P vb_app -c "SELECT voxbazaar.request_password_reset('val-seller-$( [ $i -le 2 ] && echo a || echo b)@example.test')" >/dev/null; done
P vb_app -c "SELECT voxbazaar.request_password_reset('aud-applicant@example.test'); SELECT voxbazaar.request_password_reset('aud-seller-b@example.test');" >/dev/null
( o=$(P vb_mailer -At -f - <<<"BEGIN; SELECT id FROM voxbazaar.claim_outbox(2); SELECT pg_sleep(1); COMMIT;"); grep -E '^[0-9]+$' <<<"$o" > /tmp/vbx_c1 ) & sleep 0.3
( o=$(P vb_mailer -At -f - <<<"BEGIN; SELECT id FROM voxbazaar.claim_outbox(2); COMMIT;"); grep -E '^[0-9]+$' <<<"$o" > /tmp/vbx_c2 ) & wait
both=$(cat /tmp/vbx_c1 /tmp/vbx_c2 | sort | uniq -d | wc -l); n1=$(wc -l < /tmp/vbx_c1); n2=$(wc -l < /tmp/vbx_c2)
[ "$both" = 0 ] && [ "$n1" -ge 1 ] && [ "$n2" -ge 1 ] && pass "L23 two mail workers claim at the same time: disjoint mails ($n1 + $n2), none sent twice" || failc "L23 dup=$both n1=$n1 n2=$n2"
rm -f /tmp/vbx_c1 /tmp/vbx_c2
dem(){ printf '%s\n' "BEGIN;" "SELECT session_token AS t FROM voxbazaar.open_staff_session('$1', vbx_test.code('$1', 1)) \\gset" \
  "SELECT staff_role FROM voxbazaar.set_staff_role(:'t', '$2', 'support', 'concurrency test');" "SELECT pg_sleep(1.5);" "COMMIT;" "SELECT 'COMMITTED';" |
  { o=$(P vb_app -At -f - 2>&1); grep -m1 -oE 'COMMITTED|VBX_[A-Z_]+|deadlock detected' <<<"$o"; }; }
( dem aud_super_1 aud_super_2 > /tmp/vbx_l1 ) & sleep 0.2; ( dem aud_super_2 aud_super_1 > /tmp/vbx_l2 ) & wait
a=$(cat /tmp/vbx_l1); b=$(cat /tmp/vbx_l2); rm -f /tmp/vbx_l1 /tmp/vbx_l2
left=$(P vb_app -At -c "SELECT count(*) FROM users WHERE staff_role = 'super_admin' AND status = 'active'")
[ "$left" = 1 ] && [ "$(printf '%s\n%s\n' "$a" "$b" | grep -c COMMITTED)" = 1 ] && ! grep -q deadlock <<<"$a$b" &&
  pass "L01 two Super Admins demote each other at once: one commits, the other gets $(grep -v COMMITTED <<<"$a
$b"), one Super Admin remains" || failc "L01 $a | $b | $left"

echo "== Cost of the per-request access-token check (validate_access_session), informational"
T=$(new_session aud_seller_a); SID=$(P vb_app -At -c "SELECT session_id FROM voxbazaar.issue_login_session('aud_seller_a')")
ms=$(P vb_app -At -c "\\timing off" -c "DO \$\$ DECLARE t0 timestamptz := clock_timestamp(); n int; BEGIN FOR i IN 1..2000 LOOP SELECT count(*) INTO n FROM voxbazaar.validate_access_session('$SID', 'aud_seller_a'); END LOOP; RAISE NOTICE 'MS:%', round(extract(epoch FROM clock_timestamp() - t0) * 1000 / 2000, 3); END \$\$;" 2>&1 | grep -o 'MS:[0-9.]*' | cut -d: -f2)
echo "INFO PERF validate_access_session: ${ms} ms per call inside the database (2000 calls, local PostgreSQL 16; network round trip not included)"

echo "== Earlier evidence re-checked after 0010"
vp=0; s14=""
for f in "$AUDIT"/validation/[SI][0-9][0-9].sql; do
  id=$(basename "$f" .sql); h=$(head -1 "$f"); out=$(P vb_app -f "$f" 2>&1); rc=$?
  frag=$(sed -nE 's/.*expect=error \(([^)]*)\).*/\1/p' <<<"$h")
  if [ "$id" = S14 ]; then s14=$(grep -m1 -o 'permission denied[^"]*' <<<"$out"); continue; fi
  if { grep -q 'expect=ok' <<<"$h" && [ $rc -eq 0 ]; } || { [ -n "$frag" ] && [ $rc -ne 0 ] && grep -q -- "$frag" <<<"$out"; }; then vp=$((vp+1)); else echo "    probe $id changed: $(grep -m1 ERROR <<<"$out")"; fi
done
[ -n "$s14" ] && [ "$vp" = 31 ] && pass "V01 PR #61 probes: S14 (vb_app changes users.role) now denied; the other 31 unchanged" || failc "V01 s14=$s14 vp=$vp"
for f in "$ROOT"/docs/database/proposals/refresh-tokens/probes/RT0[1-4].sql; do id=$(basename "$f" .sql); out=$(P vb_app -f "$f" 2>&1)
  grep -q 'permission denied' <<<"$out" && pass "V02 $id (refresh-token review) now refused" || failc "V02 $id still possible"; done

echo "== Rollback round trip (schema fingerprints, migration history excluded)"
out=$(apply "$U9"); grep -q 'VBX_ROLLBACK_REFUSED: 0010 is applied' <<<"$out" && pass "RB00 0009 reverse refuses while 0010 is applied" || failc "RB00 $out"
out=$(apply "$U10"); [ -z "$out" ] && [ "$(FP)" = "$F9" ] && pass "RB01 0010 reversed: schema and privileges equal the post-0009 state" || failc "RB01 $out"
out=$(apply "$U9");  [ -z "$out" ] && [ "$(FP)" = "$F8" ] && pass "RB02 0009 reversed: equal to post-0008 (tokens kept: $(P supabase_admin -At -c 'SELECT count(*) FROM voxbazaar.refresh_tokens'))" || failc "RB02 $out"
out=$(apply "$U8");  [ -z "$out" ] && [ "$(FP)" = "$F7" ] && pass "RB03 0008 reversed: equal to the 0001-0007 baseline (accounts kept: $(P supabase_admin -At -c 'SELECT count(*) FROM voxbazaar.users'))" || failc "RB03 $out"
apply "$D8" >/dev/null; [ "$(FP)" = "$F8" ] || failc "RB04 re-apply 0008"
apply "$D9" >/dev/null; [ "$(FP)" = "$F9" ] || failc "RB04 re-apply 0009"
enroll_staff
out=$(apply "$D10"); [ -z "$out" ] && [ "$(FP)" = "$F10" ] && pass "RB04 re-applying 0008, 0009 (staff re-enrolled) and 0010 reproduces the same schema" || failc "RB04 $out"
exit $ok
