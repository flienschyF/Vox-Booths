#!/usr/bin/env bash
# Tests for the refresh_tokens remediation proposal (0009a/0009b) on a NEW, EMPTY, local throwaway cluster.
# Usage: PGHOST=/tmp PGPORT=55455 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) ./run-tests.sh
# Builds 0001-0007, applies AUD-01 0008a (dependency), enrolls staff, then 0009a (additive) -> stage-A cases ->
# credentials for existing accounts -> 0008b + 0009b (revocation) -> stage-B cases -> end-to-end reset with real roles
# -> the original RT probes again.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; AUDIT="$ROOT/docs/database/audit"; AUD01="$ROOT/docs/database/proposals/aud-01"
"$AUDIT/tools/build-local-replica.sh" >/dev/null || exit 2
. "$AUDIT/tools/lib/disposable-guard.sh"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
apply(){ { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"
  echo "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '120s';"; cat "$1"; echo; echo "COMMIT;"; } | P vb_migrator -f - 2>&1; }
ok=0; pass(){ echo "PASS $*"; }; failc(){ echo "FAIL $*"; ok=1; }
pytotp(){ python3 -c 'import base64,hmac,struct,sys,time
k=base64.b32decode(sys.argv[1]+"="*(-len(sys.argv[1])%8)); c=int(time.time()//30)+int(sys.argv[2])
h=hmac.new(k,struct.pack(">Q",c),"sha1").digest(); o=h[19]&15
print("%06d"%((struct.unpack(">I",h[o:o+4])[0]&0x7fffffff)%1000000))' "$1" "$2"; }

echo "== Setup: 0001-0007, existing accounts, pgcrypto in schema extensions, AUD-01 0008a, staff enrolled"
P vb_app -f "$AUD01/tests/00_existing_users.sql"
P supabase_admin -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions; GRANT USAGE ON SCHEMA extensions TO vb_owner;"
P supabase_admin -f "$AUD01/tests/totp_helper.sql"
out=$(apply "$AUD01/0008a_staff_identity_additive.sql.draft.txt"); [ -z "$out" ] || { failc "0008a $out"; exit 1; }
for u in aud_super_1 aud_super_2 aud_support aud_moderator; do
  enr=$(P vb_migrator -At -c "SET ROLE vb_owner; SELECT voxbazaar.operator_issue_staff_enrollment('$u')")
  sec=$(P vb_app -At -c "SELECT secret_base32 FROM voxbazaar.staff_mfa_begin('$enr')"); P vb_app -c "INSERT INTO vbx_test.secrets VALUES ('$u', '$sec')"
  [ "$(P vb_app -At -c "SELECT voxbazaar.staff_mfa_confirm('$enr', '$(pytotp "$sec" -1)')")" = t ] || failc "enroll $u"
done

echo "== Stage 1: 0009a (additive)"
out=$(apply "$HERE/0009a_session_credentials_additive.sql.draft.txt"); grep -q 'role vb_mailer must exist' <<<"$out" && pass "M01 0009a refuses until the operator has created role vb_mailer" || failc "M01 $out"
P supabase_admin -c "CREATE ROLE vb_mailer LOGIN NOINHERIT;"     # operator bootstrap step (roles script)
out=$(apply "$HERE/0009a_session_credentials_additive.sql.draft.txt"); [ -z "$out" ] && pass "M02 0009a applies over existing data" || { failc "M02 $out"; exit 1; }
P supabase_admin -c "GRANT USAGE ON SCHEMA vbx_test TO vb_mailer; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA vbx_test TO vb_mailer;"

run_cases(){ local stage=$1 pass=0 fail=0
  for f in "$HERE"/tests/[A-Z][0-9][0-9].sql; do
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
  echo "# stage $stage cases total=$((pass+fail)) pass=$pass fail=$fail"; }
run_cases A

echo "== Transition: existing accounts get a database password verifier"
out=$(apply "$HERE/0009b_revoke_session_writes.sql.draft.txt"); grep -q 'no database password verifier' <<<"$out" && pass "M03 0009b refuses while active accounts have no verifier" || failc "M03 $out"
# Simulated here by the owner; in a real environment existing accounts get it through a password reset (README).
P vb_migrator -c "SET ROLE vb_owner; INSERT INTO voxbazaar.user_credentials (user_id, verifier) SELECT id, voxbazaar.password_verifier('Super-horse-1') FROM voxbazaar.users WHERE status = 'active' ON CONFLICT DO NOTHING;"
out=$(apply "$AUD01/0008b_revoke_direct_user_writes.sql.draft.txt"); [ -z "$out" ] && pass "M04 AUD-01 0008b applies" || failc "M04 $out"
out=$(apply "$HERE/0009b_revoke_session_writes.sql.draft.txt"); [ -z "$out" ] && pass "M05 0009b applies" || { failc "M05 $out"; exit 1; }
echo "== Stage 3 cases"
run_cases B

echo "== E01 end-to-end password reset with the real roles (API = vb_app, mail worker = vb_mailer)"
tok=$(P vb_app -At -c "SELECT session_token FROM voxbazaar.register_account('aud_e01', 'aud_e01@example.test', 'E01', 'Correct-horse-9', '\$argon2id\$v=19\$m=65536,t=2,p=1\$c3ludGhldGlj\$ZTAx')")
P vb_app -At -c "SELECT voxbazaar.request_password_reset('aud_e01@example.test')" >/dev/null
IFS='|' read -r mid link <<<"$(P vb_mailer -At -c "SELECT id, payload->>'token' FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud_e01@example.test'")"
P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($mid)" >/dev/null       # the worker confirms the email was sent
uid=$(P vb_app -At -c "SELECT voxbazaar.complete_password_reset('$link', 'New-horse-77', '\$argon2id\$v=19\$m=65536,t=2,p=1\$c3ludGhldGlj\$ZTAy')")
new=$(P vb_app -At -c "SELECT outcome FROM voxbazaar.login_with_password('aud_e01@example.test', 'New-horse-77')")
old=$(P vb_app -At -c "SELECT count(*) FROM voxbazaar.rotate_login_session('$tok')")
kept=$(P supabase_admin -At -c "SELECT count(*) FROM voxbazaar.mail_outbox WHERE payload ? 'token'")
[ ${#link} = 64 ] && [ "$uid" = aud_e01 ] && [ "$new" = ok ] && [ "$old" = 0 ] && [ "$kept" = 0 ] &&
  pass "E01 only the mail worker saw the link; reset worked; old session ended; new password signs in; no token left in the outbox" ||
  failc "E01 link=${#link} uid=$uid new=$new old=$old kept=$kept"

echo "== The original RT probes, now as vb_app after 0009b"
for f in "$HERE"/probes/RT0[1-4].sql; do id=$(basename "$f" .sql); out=$(P vb_app -f "$f" 2>&1)
  grep -q 'permission denied' <<<"$out" && pass "$id now refused: $(grep -m1 -o 'permission denied[^"]*' <<<"$out")" || failc "$id still possible"; done
exit $ok
