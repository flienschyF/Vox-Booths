#!/usr/bin/env bash
# Integrated local tests for the candidate migrations 0008 (staff identity, AUD-01), 0009 (sessions, throttle, reset
# outbox), 0010 (revocation) and 0011 (password-reset cutover), including their reverse drafts. Forward steps are applied
# by the REPOSITORY'S OWN EXECUTOR (executor/apply-candidates.ts: executeMigrations + migrationDriver + SQL policy).
# NEW, EMPTY, local throwaway cluster only. Never Supabase.
# Usage: PGHOST=/tmp PGPORT=55456 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) ./run-tests.sh
# Needs psql (PostgreSQL 16/17 with the pgcrypto contrib module), python3 and bun (the API's runtime).
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"; AUDIT="$ROOT/docs/database/audit"; AUD01="$ROOT/docs/database/proposals/aud-01"
U11="$HERE/0011_password_reset_cutover.down.sql.draft.txt"; PRIV="$HERE/privileges"
U8="$AUD01/0008_staff_identity_additive.down.sql.draft.txt"; U9="$HERE/0009_session_lineage_auth_hardening.down.sql.draft.txt"; U10="$HERE/0010_revoke_direct_auth_writes.down.sql.draft.txt"
"$AUDIT/tools/build-local-replica.sh" >/dev/null || exit 2      # enrolls a pristine local cluster, refuses anything else
. "$AUDIT/tools/lib/disposable-guard.sh"                          # verified once; later steps add schema "extensions"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -U "$@"; }
# Forward: the real executor (vb_migrator over the Unix socket; history, checksums, advisory lock, SQL policy).
mig(){ ( cd "$ROOT/apps/api" && bun "$HERE/executor/apply-candidates.ts" "$1" ) 2>&1; }
# Reverse drafts are operator scripts (DROP/DELETE are forbidden in forward migrations): same role and settings as the executor.
apply(){ { echo "BEGIN; SET LOCAL ROLE vb_owner; SET LOCAL search_path = pg_catalog, voxbazaar, pg_temp;"
  echo "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';"; cat "$1"; echo; echo "COMMIT;"; } | P vb_migrator -f - 2>&1; }
FP(){ P supabase_admin -At -f "$AUDIT/tools/fingerprint.sql" | python3 -c "import json,sys;d=json.load(sys.stdin);print(' '.join(k+'='+v['md5'][:12] for k,v in sorted(d.items()) if k!='history'))"; }
# Privilege baseline: compare the collector output with the committed allow-list of that stage.
privs(){ local want="$PRIV/baseline-$1.txt" got; got=$(P supabase_admin -At -f "$PRIV/collect.sql" 2>&1) || { failc "PV$1 collector failed: $got"; return; }
  if [ "${VBX_WRITE_BASELINES:-0}" = 1 ]; then printf '%s\n' "$got" > "$want"; echo "INFO wrote $(basename "$want")"; return; fi
  if diff <(printf '%s\n' "$got") "$want" > /tmp/vbx_priv.diff; then pass "PV$1 privileges equal the reviewed allow-list baseline-$1.txt ($(wc -l < "$want") lines)"
  else failc "PV$1 privileges differ from baseline-$1.txt"; sed 's/^/      | /' /tmp/vbx_priv.diff | head -20; fi; rm -f /tmp/vbx_priv.diff; }
verify_staff(){ local out want="$PRIV/reviewed-functions-$1.txt"; out=$(P supabase_admin -At -f "$PRIV/verify-staff-functions.sql" 2>&1)
  grep -q VIOLATION <<<"$out" && { failc "SF$1 $(grep VIOLATION <<<"$out")"; return; }
  if [ "${VBX_WRITE_BASELINES:-0}" = 1 ]; then grep '^PIN ' <<<"$out" > "$want"; echo "INFO wrote $(basename "$want")"; fi
  if ! diff <(grep '^PIN ' <<<"$out") "$want" > /tmp/vbx_pin.diff; then failc "SF$1 function sources differ from the reviewed pins"; sed 's/^/      | /' /tmp/vbx_pin.diff | head; rm -f /tmp/vbx_pin.diff; return; fi
  rm -f /tmp/vbx_pin.diff
  pass "SF$1 staff functions derive the actor from an MFA-bound staff session; sources equal the reviewed pins ($(grep -c '^PIN ' <<<"$out")): $(tail -1 <<<"$out")"; }
canary(){ # Maintenance-window canary (MAILER_CONTRACT.md §6): the operator queues one reset mail, the worker delivers it.
  P vb_migrator -c "SET ROLE vb_owner; SELECT voxbazaar.request_password_reset('aud-super-1@example.test')" >/dev/null
  c=$(P vb_mailer -At -F' ' -c "SELECT id, claim_token FROM voxbazaar.claim_outbox(1)")
  P vb_mailer -At -c "SELECT voxbazaar.complete_outbox(${c%% *}, '${c#* }')" >/dev/null; }
ok=0; pass(){ echo "PASS $*"; }; failc(){ echo "FAIL $*"; ok=1; }
# Each session's full output is captured first (a reader that stops early would kill psql mid-transaction).
two(){ ( o=$(P vb_app -At -f - <<<"$1" 2>&1); grep -m1 -oE "$3" <<<"$o" > /tmp/vbx_c1 ) & sleep 0.3
       ( o=$(P vb_app -At -f - <<<"$2" 2>&1); grep -m1 -oE "$3" <<<"$o" > /tmp/vbx_c2 ) & wait; }
pytotp(){ python3 -c 'import base64,hmac,struct,sys,time
k=base64.b32decode(sys.argv[1]+"="*(-len(sys.argv[1])%8)); c=int(time.time()//30)+int(sys.argv[2])
h=hmac.new(k,struct.pack(">Q",c),"sha1").digest(); o=h[19]&15
print("%06d"%((struct.unpack(">I",h[o:o+4])[0]&0x7fffffff)%1000000))' "$1" "$2"; }
enroll_staff(){ for u in aud_super_1 aud_super_2 aud_support aud_moderator; do
  enr=$(P vb_migrator -At -c "SET ROLE vb_owner; SELECT voxbazaar.operator_issue_staff_enrollment('$u', NULL)")
  sec=$(P vb_app -At -c "SELECT secret_base32 FROM voxbazaar.staff_mfa_begin('$enr')")
  P supabase_admin -c "INSERT INTO vbx_test.secrets VALUES ('$u', '$sec') ON CONFLICT (user_id) DO UPDATE SET secret_base32 = excluded.secret_base32"
  [ "$(P vb_app -At -c "SELECT voxbazaar.staff_mfa_confirm('$enr', '$(pytotp "$sec" -1)')")" = t ] || failc "enroll $u"
done; }
run_cases(){ local stage=$1 dir=$2 pass=0 fail=0
  for f in "$dir"/[A-Z][0-9][0-9].sql; do
    h=$(head -1 "$f"); id=$(basename "$f" .sql); st=$(sed -E 's/.*stage=([ABC]+).*/\1/' <<<"$h")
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
# The repository executor's strict LOCAL policy refuses a runtime role that can create temporary objects (here inherited
# from PUBLIC, as on Supabase). Hosted TEMP is a separate, still-pending approval item (apps/api/db/hosted-trust-policy.ts);
# this disposable cluster follows the strict local policy instead.
P supabase_admin -c "REVOKE TEMPORARY ON DATABASE postgres FROM PUBLIC;"
# Platform prerequisite of 0008, present on Supabase: pgcrypto in schema "extensions", usable by vb_owner.
P supabase_admin -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions; GRANT USAGE ON SCHEMA extensions TO vb_owner;"
F7=$(FP); privs 0007
out=$(P vb_app -At -c "BEGIN; UPDATE users SET role = 'admin', staff_role = 'super_admin' WHERE id = 'aud_buyer' RETURNING role; ROLLBACK;" 2>&1)
[ "$out" = admin ] && echo "INFO H01 today vb_app can make a buyer Super Admin with one UPDATE" || failc "H01 $out"
out=$(P vb_app -At -c "BEGIN; INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_h', 'aud_super_1', 'h', now() + interval '100 years') RETURNING 'minted'; ROLLBACK;" 2>&1)
[ "$out" = minted ] && echo "INFO H03 today vb_app can mint a 100-year session for a Super Admin" || failc "H03 $out"

echo "== 0008 (staff identity, additive)"
out=$( cd "$ROOT/apps/api" && bun "$HERE/executor/apply-candidates.ts" --check 2>&1 ); grep -q '^OK 7 repository migrations + 4 candidates' <<<"$out" && pass "M-1 offline: candidate checksums pinned and the repository SQL policy accepts 0008-0011" || failc "M-1 $out"
out=$( cd "$ROOT/apps/api" && VB_DISPOSABLE_TOKEN=$(printf '0%.0s' $(seq 32)) bun "$HERE/executor/apply-candidates.ts" 0008 2>&1 )
grep -q 'REFUSED Refusing: disposable enrollment marker' <<<"$out" && pass "M-2 the candidate executor refuses a cluster not enrolled for this token (F12)" || failc "M-2 $out"
P supabase_admin -c "ALTER SCHEMA extensions RENAME TO extensions_hidden"
out=$(mig 0008); grep -q 'REFUSED.*VBX_PREREQUISITE: pgcrypto' <<<"$out" && pass "M00 0008 refuses without pgcrypto in schema extensions (nothing recorded)" || failc "M00 $out"
P supabase_admin -c "ALTER SCHEMA extensions_hidden RENAME TO extensions"
P supabase_admin -f "$AUD01/tests/totp_helper.sql"
P supabase_admin -c "GRANT USAGE ON SCHEMA vbx_test TO vb_mailer; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA vbx_test TO vb_mailer;"
vec=$(P supabase_admin -At -c "SELECT string_agg(vbx_test.hotp(convert_to('12345678901234567890','UTF8'), t/30, 8), ',' ORDER BY t)
  FROM unnest(ARRAY[59,1111111109,1111111111,1234567890,2000000000,20000000000]::bigint[]) t")
[ "$vec" = "94287082,07081804,14050471,89005924,69279037,65353130" ] && pass "T00 test TOTP helper matches the RFC 6238 SHA-1 vectors" || failc "T00 $vec"
P vb_app -c "UPDATE users SET shop_id = 'aud_shop_b' WHERE id = 'aud_seller_a'"
out=$(mig 0008); grep -q 'REFUSED.*users_shop_owned_fk' <<<"$out" && pass "M01 0008 refuses while a user points at a shop they do not own" || failc "M01 $out"
P vb_app -c "UPDATE users SET shop_id = 'aud_shop_a' WHERE id = 'aud_seller_a'"
out=$(mig 0008); [ "$out" = "APPLIED 0008_staff_identity_additive.sql" ] && pass "M02 the real executor applies 0008 over existing valid accounts and records it" || { failc "M02 $out"; exit 1; }
F8=$(FP); privs 0008; verify_staff 0008
js=$( cd "$ROOT" && bun -e "const {PERMISSIONS}=await import('./packages/shared/src/index.ts'); for (const k of ['staff:manage','users:manage','sellers:review']) console.log(k+'='+[...PERMISSIONS[k]].sort().join(','))" )
db=$(P supabase_admin -At -c "SELECT prosrc FROM pg_proc WHERE oid = 'voxbazaar.staff_actor(text,text)'::regprocedure" | python3 -c '
import re,sys
for k,v in re.findall(r"WHEN (\x27[a-z:]+\x27) THEN ARRAY\[([^\]]*)\]", sys.stdin.read()):
    print(k.strip(chr(39)) + "=" + ",".join(sorted(x.strip().strip(chr(39)) for x in v.split(","))))')
[ "$js" = "$db" ] && pass "T03 staff_actor permissions equal packages/shared PERMISSIONS: $(tr '\n' ' ' <<<"$db")" || failc "T03 shared=[$js] db=[$db]"
vec=$(P supabase_admin -At -c "SELECT voxbazaar.totp_at(convert_to('12345678901234567890','UTF8'), 1) || ',' || voxbazaar.base32(convert_to('12345678901234567890','UTF8'))")
[ "$vec" = "287082,GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" ] && pass "T01 draft TOTP and base32 match RFC 6238 and RFC 4648" || failc "T01 $vec"

echo "== 0009 (sessions, throttle, reset outbox, additive)"
P supabase_admin -c "ALTER ROLE vb_mailer RENAME TO vb_mailer_tmp"
out=$(mig 0009); grep -q 'REFUSED.*role vb_mailer must exist' <<<"$out" && pass "M03 0009 refuses until the operator has created vb_mailer" || failc "M03 $out"
P supabase_admin -c "ALTER ROLE vb_mailer_tmp RENAME TO vb_mailer"
out=$(mig 0009); [ "$out" = "APPLIED 0009_session_lineage_auth_hardening.sql" ] && pass "M04 0009 applies over existing tokens (backfilled into sessions)" || { failc "M04 $out"; exit 1; }
F9=$(FP); privs 0009; verify_staff 0009
out=$(mig 0010); grep -q 'REFUSED.*no active Super Admin has confirmed' <<<"$out" && pass "M05 0010 refuses while no Super Admin has a second factor" || failc "M05 $out"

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
out=$(mig 0010); [ "$out" = "APPLIED 0010_revoke_direct_auth_writes.sql" ] && pass "M06 0010 applies once every active staff member has a second factor" || { failc "M06 $out"; exit 1; }
F10=$(FP); privs 0010; verify_staff 0010
[ "$(P supabase_admin -At -c "SELECT count(*) FROM voxbazaar.login_sessions WHERE revoked_at IS NULL AND left(id, 6) = 'ls_rt_'")" = 0 ] &&
  [ "$(P supabase_admin -At -c "SELECT count(*) FROM voxbazaar.refresh_tokens WHERE revoked_at IS NULL AND left(id, 3) = 'pr_'")" = 0 ] &&
  pass "M06b cutover: every session and reset link created by today's API ends at 0010 (one forced sign-in)" || failc "M06b legacy sessions still live"
echo "== Stage B: after 0010"
run_cases B "$AUD01/tests"; run_cases B "$HERE/tests"
out=$(P supabase_admin -At -f "$PRIV/verifier-negative-control.sql" 2>&1)
miss=""; for want in 'R1 voxbazaar.vbx_forged' 'R2 voxbazaar.vbx_forged' 'R4 voxbazaar.review_shop.*staff session' 'R4 voxbazaar.set_user_status.*EXCEPTION' \
  'R4 voxbazaar.reset_staff_mfa.*DECLARE' 'R2 voxbazaar.set_staff_role\(text,text\) ' ; do grep -qE "VIOLATION $want" <<<"$out" || miss="$miss [$want]"; done
pins=$(diff <(grep '^PIN ' <<<"$out") "$PRIV/reviewed-functions-0010.txt" | grep -c '^<')
[ -z "$miss" ] && [ "$pins" -ge 3 ] && pass "SF-neg verifier control: forged actor id, comment-only check, swallowing EXCEPTION handler, DECLARE side effect and unreviewed overload all reported; $pins changed pins (rolled back)" || failc "SF-neg missing:$miss pins=$pins"

echo "== Password-reset cutover (0011): only after the mail worker has delivered a canary"
out=$(mig 0011); grep -q 'REFUSED.*no reset mail was delivered' <<<"$out" && pass "M07 0011 refuses until the mail worker has delivered a reset mail" || failc "M07 $out"
canary
out=$(mig 0011); [ "$out" = "APPLIED 0011_password_reset_cutover.sql" ] && pass "M08 0011 applies after the canary; vb_app may now request and complete resets" || { failc "M08 $out"; exit 1; }
F11=$(FP); privs 0011; verify_staff 0011
out=$(P supabase_admin -At -f "$PRIV/collector-negative-control.sql" 2>&1); d=$(diff <(printf '%s\n' "$out") "$PRIV/baseline-0011.txt" | grep '^<')
miss=""; for want in 'users \| vb_mailer \| SELECT .*WITH GRANT OPTION' 'verifications_guard.*enabled=D' 'staff_mfa \| pg_monitor' 'policy voxbazaar.reports \| vbx_probe' \
  'login_allowed\(text\) \| definer .*src-md5' 'role-setting vb_app .*work_mem' 'parameter session_replication_role \| vb_app' 'publication vbx_probe' 'schema voxbazaar \| pg_monitor'; do
  grep -qE "$want" <<<"$d" || miss="$miss [$want]"; done
[ -z "$miss" ] && pass "PV-neg collector control: grant option, disabled trigger, foreign grantee, policy, changed body, role setting, parameter ACL, publication and schema grant all appear in the diff (rolled back)" || failc "PV-neg missing:$miss"
out=$(mig 0011); [ "$out" = "APPLIED nothing (already current)" ] && pass "M09 re-running the executor is a no-op (history and checksums verified)" || failc "M09 $out"
echo "== Stage C: after 0011"
run_cases C "$AUD01/tests"; run_cases C "$HERE/tests"

echo "== Concurrency (two real sessions each)"

new_session(){ P vb_app -At -c "SELECT refresh_token FROM voxbazaar.issue_verified_login('$1', vbx_test.pw('$1'))"; }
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
# Mailer fencing under concurrency (owner request 2026-11-14 after PR #67: MAILER_STALE_ACK_ACCEPTED). Separate worker
# connections as vb_mailer; the operator (vb_owner) queues mails and simulates an expired lease. Every claim returns a
# new claim token (a claim generation); only the newest generation may complete or fail the mail.
queue(){ P vb_migrator -At -c "SET ROLE vb_owner; SELECT voxbazaar.request_password_reset('$1')" >/dev/null
  P supabase_admin -At -c "SELECT max(id) FROM voxbazaar.mail_outbox WHERE to_email = '$1' AND sent_at IS NULL AND dead_at IS NULL"; }
claim(){ P vb_mailer -At -F' ' -c "SELECT id, claim_token FROM voxbazaar.claim_outbox(50)" | awk -v id="$1" '$1 == id {print $2}'; }
expire(){ P supabase_admin -At -c "UPDATE voxbazaar.mail_outbox SET claimed_at = now() - interval '6 minutes' WHERE id = $1" >/dev/null; }
row(){ P supabase_admin -At -c "SELECT (sent_at IS NOT NULL)::int || '|' || attempts || '|' || coalesce(last_error, '-') || '|' || (payload = '{}'::jsonb)::int FROM voxbazaar.mail_outbox WHERE id = $1"; }
# L24: the old worker acknowledges WHILE a newer worker is reclaiming (row lock held); after the reclaim commits, the old
# acknowledgement and the old failure report change nothing; the new worker completes once.
m=$(queue aud-seller-a@example.test); tA=$(claim $m); expire $m
( P vb_mailer -At -F' ' -f - <<<"BEGIN; SELECT id, claim_token FROM voxbazaar.claim_outbox(50); SELECT pg_sleep(1); COMMIT;" | awk -v id="$m" '$1 == id {print $2}' > /tmp/vbx_tb ) & sleep 0.3
ackA=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tA')"); wait; tB=$(cat /tmp/vbx_tb); rm -f /tmp/vbx_tb
P vb_mailer -At -c "SELECT voxbazaar.fail_outbox($m, '$tA', 'late failure from the old worker')" >/dev/null
before=$(row $m); ackB=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tB')"); after=$(row $m)
[ -n "$tA" ] && [ -n "$tB" ] && [ "$tA" != "$tB" ] && [ "$ackA" = f ] && [ "$before" = "0|2|-|0" ] && [ "$ackB" = t ] && [ "$after" = "1|2|-|1" ] &&
  pass "L24 reclaimed mail: the expired worker's acknowledgement (sent while the reclaim held the row) and its failure report are refused; the new claim completes once" || failc "L24 ackA=$ackA before=$before ackB=$ackB after=$after"
# L25: a lost acknowledgement: the first worker sent but its ack never arrived; after the lease the mail is offered again
# (a second delivery attempt: delivery is at least once), the second worker completes, the first worker's retried ack is refused.
m=$(queue aud-support@example.test); tA=$(claim $m); expire $m; tB=$(claim $m)
ackB=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tB')"); ackA=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tA')"); r=$(row $m)
[ "$ackB" = t ] && [ "$ackA" = f ] && [ "$r" = "1|2|-|1" ] &&
  pass "L25 lost acknowledgement: re-offered once after the lease (2 attempts, at-least-once), newest claim completes, the late retry of the old ack is refused" || failc "L25 ackB=$ackB ackA=$ackA row=$r"
# L26 (revision 9, hard expiry): an expired claim that nobody took over can no longer acknowledge. The mail (same link,
# same id) is offered again: this is the documented duplicate-delivery case; the provider idempotency key is the mail id.
m=$(queue aud-moderator@example.test); tA=$(claim $m); expire $m
ackA=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tA')"); r1=$(row $m)
link1=$(P supabase_admin -At -c "SELECT payload->>'token' FROM voxbazaar.mail_outbox WHERE id = $m")
tB=$(claim $m); link2=$(P supabase_admin -At -c "SELECT payload->>'token' FROM voxbazaar.mail_outbox WHERE id = $m")
ackB=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tB')"); r2=$(row $m)
[ "$ackA" = f ] && [ "$r1" = "0|1|-|0" ] && [ -n "$tB" ] && [ -n "$link1" ] && [ "$link1" = "$link2" ] && [ "$ackB" = t ] && [ "$r2" = "1|2|-|1" ] &&
  pass "L26 expired but not reclaimed: the late acknowledgement is refused; the same mail and link are offered again and the new claim completes (2 attempts)" || failc "L26 ackA=$ackA r1=$r1 ackB=$ackB r2=$r2"
# L27: duplicate acknowledgements with the same token at the same moment: exactly one succeeds.
m=$(queue aud-super-2@example.test); tA=$(claim $m)
( P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tA')" > /tmp/vbx_k1 ) & ( P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tA')" > /tmp/vbx_k2 ) & wait
both=$(cat /tmp/vbx_k1 /tmp/vbx_k2 | sort | tr '\n' ' '); rm -f /tmp/vbx_k1 /tmp/vbx_k2
[ "$both" = "f t " ] && pass "L27 two simultaneous acknowledgements with one claim token: exactly one succeeds" || failc "L27 $both"
# L29: an expired, unreclaimed claim cannot report a failure either: no release, no error text, no dead letter.
m=$(queue aud-seller-b@example.test); tA=$(claim $m); expire $m
P vb_mailer -At -c "SELECT voxbazaar.fail_outbox($m, '$tA', 'late failure')" >/dev/null; r=$(row $m); again=$(claim $m)
[ "$r" = "0|1|-|0" ] && [ -n "$again" ] &&
  pass "L29 expired, unreclaimed failure report refused (no error recorded, nothing released); the mail is claimable again" || failc "L29 row=$r again=$again"
# L30: the lease boundary: 4 min 50 s after the claim the acknowledgement counts; 5 min 10 s after, it does not.
m=$(queue aud-applicant@example.test); tA=$(claim $m)
P supabase_admin -At -c "UPDATE voxbazaar.mail_outbox SET claimed_at = now() - interval '5 minutes 10 seconds' WHERE id = $m" >/dev/null
late=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tA')")
tB=$(claim $m); P supabase_admin -At -c "UPDATE voxbazaar.mail_outbox SET claimed_at = now() - interval '4 minutes 50 seconds' WHERE id = $m" >/dev/null
inside=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tB')")
[ "$late" = f ] && [ "$inside" = t ] && pass "L30 lease boundary: acknowledged at 4:50 counts, at 5:10 refused" || failc "L30 late=$late inside=$inside"
# L31: provider ambiguity (timeout, unknown outcome): the worker reports it with fail_outbox inside its lease; the mail is
# offered again at once with the SAME id and link, so a provider idempotency key on the mail id suppresses a duplicate.
m=$(queue aud-super-1@example.test); tA=$(claim $m); link1=$(P supabase_admin -At -c "SELECT payload->>'token' FROM voxbazaar.mail_outbox WHERE id = $m")
P vb_mailer -At -c "SELECT voxbazaar.fail_outbox($m, '$tA', 'provider_ambiguous: timeout')" >/dev/null
tB=$(claim $m); link2=$(P supabase_admin -At -c "SELECT payload->>'token' FROM voxbazaar.mail_outbox WHERE id = $m")
ackB=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tB')"); r=$(row $m)
[ -n "$tB" ] && [ "$link1" = "$link2" ] && [ "$ackB" = t ] && [ "$r" = "1|2|provider_ambiguous: timeout|1" ] &&
  pass "L31 provider ambiguity: reported inside the lease, re-offered at once with the same id and link (idempotency key stable), then completed" || failc "L31 tB=$tB ackB=$ackB row=$r"
# L32: reclaim race at expiry: the old worker's late acknowledgement and a new claim at the same moment: the ack is
# refused whichever runs first; the new claim gets the mail exactly once.
m=$(queue val-seller-b@example.test); tA=$(claim $m); expire $m
( P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tA')" > /tmp/vbx_r1 ) & ( claim $m > /tmp/vbx_r2 ) & wait
ackA=$(cat /tmp/vbx_r1); tB=$(cat /tmp/vbx_r2); rm -f /tmp/vbx_r1 /tmp/vbx_r2
ackB=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tB')"); r=$(row $m)
[ "$ackA" = f ] && [ -n "$tB" ] && [ "$ackB" = t ] && [ "$r" = "1|2|-|1" ] &&
  pass "L32 reclaim race at expiry: the late acknowledgement is refused, the concurrent reclaim wins once and completes" || failc "L32 ackA=$ackA tB=$tB ackB=$ackB row=$r"
# L33: hard expiry on the LAST attempt must not leave a mail stuck (attempts = 5, never offered, never dead): the next
# claim run dead-letters it, clears the link and audits it.
m=$(queue val-seller-a@example.test); tA=$(claim $m)
P supabase_admin -At -c "UPDATE voxbazaar.mail_outbox SET attempts = 5, claimed_at = now() - interval '6 minutes' WHERE id = $m" >/dev/null
ackA=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tA')"); again=$(claim $m)
d=$(P supabase_admin -At -c "SELECT (dead_at IS NOT NULL)::int || '|' || (payload = '{}'::jsonb)::int || '|' || last_error FROM voxbazaar.mail_outbox WHERE id = $m")
[ "$ackA" = f ] && [ -z "$again" ] && [ "$d" = "1|1|lease expired on the last attempt" ] &&
  pass "L33 last attempt expired: refused ack, then dead-lettered with the link cleared (no stuck mail)" || failc "L33 ackA=$ackA again=$again d=$d"
# L28: a stale worker cannot fail a newer claim into the dead letter: five stale failure reports leave the newest lease intact.
m=$(queue aud-buyer@example.test)
tA=$(claim $m); expire $m; tB=$(claim $m)
for i in 1 2 3 4 5; do P vb_mailer -At -c "SELECT voxbazaar.fail_outbox($m, '$tA', 'stale $i')" >/dev/null; done
r=$(row $m); ackB=$(P vb_mailer -At -c "SELECT voxbazaar.complete_outbox($m, '$tB')")
[ "$r" = "0|2|-|0" ] && [ "$ackB" = t ] &&
  pass "L28 five stale failure reports cannot release, dead-letter or annotate a newer claim; the newer worker still completes" || failc "L28 row=$r ackB=$ackB"
# L02 (review finding F8): ten rounds of two Super Admins demoting each other with no stagger, each rolled back. The
# fixed lock order (all Super Admin rows in id order before the target) must never deadlock. Sign-in happens first, in
# its own committed transactions, as in the API (a sign-in inside the same transaction would add its own row lock).
st1=$(P vb_app -At -c "SELECT session_token FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', -1))")
st2=$(P vb_app -At -c "SELECT session_token FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_2'), 'aud_super_2', vbx_test.code('aud_super_2', -1))")
dem2(){ printf '%s\n' "BEGIN;" "SELECT staff_role FROM voxbazaar.set_staff_role('$1', '$2', 'support', 'lock order test');" "SELECT pg_sleep(0.2);" "ROLLBACK;" |
  { o=$(P vb_app -At -f - 2>&1); grep -c 'deadlock detected' <<<"$o"; }; }
dl=0; for r in 1 2 3 4 5 6 7 8 9 10; do
  ( dem2 "$st1" aud_super_2 > /tmp/vbx_d1 ) & ( dem2 "$st2" aud_super_1 > /tmp/vbx_d2 ) & wait
  dl=$((dl + $(cat /tmp/vbx_d1) + $(cat /tmp/vbx_d2))); done; rm -f /tmp/vbx_d1 /tmp/vbx_d2
P vb_app -c "SELECT voxbazaar.close_staff_session('$st1'), voxbazaar.close_staff_session('$st2')" >/dev/null
[ "$dl" = 0 ] && pass "L02 ten unstaggered rounds of two Super Admins demoting each other: no deadlock (fixed lock order)" || failc "L02 $dl deadlocks"
dem(){ printf '%s\n' "BEGIN;" "SELECT session_token AS t FROM voxbazaar.open_staff_session(vbx_test.login('$1'), '$1', vbx_test.code('$1', 1)) \\gset" \
  "SELECT staff_role FROM voxbazaar.set_staff_role(:'t', '$2', 'support', 'concurrency test');" "SELECT pg_sleep(1.5);" "COMMIT;" "SELECT 'COMMITTED';" |
  { o=$(P vb_app -At -f - 2>&1); grep -m1 -oE 'COMMITTED|VBX_[A-Z_]+|deadlock detected' <<<"$o"; }; }
( dem aud_super_1 aud_super_2 > /tmp/vbx_l1 ) & sleep 0.2; ( dem aud_super_2 aud_super_1 > /tmp/vbx_l2 ) & wait
a=$(cat /tmp/vbx_l1); b=$(cat /tmp/vbx_l2); rm -f /tmp/vbx_l1 /tmp/vbx_l2
left=$(P vb_app -At -c "SELECT count(*) FROM users WHERE staff_role = 'super_admin' AND status = 'active'")
[ "$left" = 1 ] && [ "$(printf '%s\n%s\n' "$a" "$b" | grep -c COMMITTED)" = 1 ] && ! grep -q deadlock <<<"$a$b" &&
  pass "L01 two Super Admins demote each other at once: one commits, the other gets $(grep -v COMMITTED <<<"$a
$b"), one Super Admin remains" || failc "L01 $a | $b | $left"

echo "== Cost of the per-request access-token check (auth_session_active), informational"
T=$(new_session aud_seller_a); SID=$(P vb_app -At -c "SELECT session_id FROM voxbazaar.issue_verified_login('aud_seller_a', vbx_test.pw('aud_seller_a'))")
ms=$(P vb_app -At -c "\\timing off" -c "DO \$\$ DECLARE t0 timestamptz := clock_timestamp(); n int; BEGIN FOR i IN 1..2000 LOOP SELECT voxbazaar.auth_session_active('aud_seller_a', '$SID')::int INTO n; END LOOP; RAISE NOTICE 'MS:%', round(extract(epoch FROM clock_timestamp() - t0) * 1000 / 2000, 3); END \$\$;" 2>&1 | grep -o 'MS:[0-9.]*' | cut -d: -f2)
echo "INFO PERF auth_session_active: ${ms} ms per call inside the database (2000 calls, local PostgreSQL 16; network round trip not included)"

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

echo "== Rollback round trip (schema fingerprints; reverse drafts also remove their history row)"
out=$(apply "$U9"); grep -q 'VBX_ROLLBACK_REFUSED: latest applied migration is 0011' <<<"$out" && pass "RB00 0009 reverse refuses while a later migration is applied" || failc "RB00 $out"
out=$(apply "$U11"); [ -z "$out" ] && [ "$(FP)" = "$F10" ] && privs 0010 && pass "RB01a 0011 reversed: reset functions no longer executable by vb_app; equal to post-0010" || failc "RB01a $out"
out=$(apply "$U10"); [ -z "$out" ] && [ "$(FP)" = "$F9" ] && pass "RB01 0010 reversed: schema and privileges equal the post-0009 state" || failc "RB01 $out"
out=$(apply "$U9");  [ -z "$out" ] && [ "$(FP)" = "$F8" ] && pass "RB02 0009 reversed: equal to post-0008 (tokens kept: $(P supabase_admin -At -c 'SELECT count(*) FROM voxbazaar.refresh_tokens'))" || failc "RB02 $out"
out=$(apply "$U8");  [ -z "$out" ] && [ "$(FP)" = "$F7" ] && pass "RB03 0008 reversed: equal to the 0001-0007 baseline (accounts kept: $(P supabase_admin -At -c 'SELECT count(*) FROM voxbazaar.users'))" || failc "RB03 $out"
privs 0007
[ "$(P supabase_admin -At -c "SELECT max(id) FROM voxbazaar.schema_migrations")" = 0007 ] && pass "RB03b history is back to 0007, so the executor sees a clean prefix" || failc "RB03b history"
out=$(mig 0009); [ "$out" = "APPLIED 0008_staff_identity_additive.sql 0009_session_lineage_auth_hardening.sql" ] && [ "$(FP)" = "$F9" ] || failc "RB04 re-apply 0008+0009: $out"
enroll_staff
out=$(mig 0010); [ "$(FP)" = "$F10" ] || failc "RB04 re-apply 0010: $out"
canary; out=$(mig 0011)
[ "$out" = "APPLIED 0011_password_reset_cutover.sql" ] && [ "$(FP)" = "$F11" ] && pass "RB04 the executor re-applies 0008-0011 (staff re-enrolled, canary re-sent) and reproduces the same schema" || failc "RB04 $out"
exit $ok
