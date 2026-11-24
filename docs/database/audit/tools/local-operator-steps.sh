#!/usr/bin/env bash
# Operator steps between migrations 0009 and 0010 on a DISPOSABLE local replica only (called by build-local-replica.sh).
# The same steps for real environments: docs/database/migrations/OPERATOR_STEPS_0008_0013.md. Synthetic values only:
#   A. first Super Admin (bootstrap_super_admin, or operator_issue_staff_enrollment if one exists) and its second
#      factor (staff_mfa_begin + staff_mfa_confirm with a TOTP computed here; the secret never leaves this process);
#   B. canary reset mail: request_password_reset as the operator, claimed and acknowledged by vb_mailer.
# Idempotent: skips A if an active Super Admin already has a confirmed factor, B if a reset mail was sent in the last 24 h.
set -euo pipefail
. "$(cd "$(dirname "$0")" && pwd)/lib/disposable-guard.sh"
P(){ psql -X -d postgres -v ON_ERROR_STOP=1 -q -At -U "$@"; }
OWNER(){ P vb_migrator -c "SET ROLE vb_owner; $1"; }
totp(){ python3 -I -c 'import base64,hmac,struct,sys,time
k=base64.b32decode(sys.argv[1]+"="*(-len(sys.argv[1])%8)); c=int(time.time()//30)-1
h=hmac.new(k,struct.pack(">Q",c),"sha1").digest(); o=h[19]&15
print("%06d"%((struct.unpack(">I",h[o:o+4])[0]&0x7fffffff)%1000000))' "$1"; }
HASH='$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGljLWxvY2Fs$c3ludGhldGljLW5vdC1hLXBhc3N3b3Jk'   # synthetic, matches the format only

num(){ [[ "$1" =~ ^[0-9]+$ ]] || { echo "unexpected answer from the replica: $1" >&2; exit 1; }; }
ready=$(OWNER "SELECT count(*) FROM voxbazaar.users u JOIN voxbazaar.staff_mfa m ON m.user_id = u.id AND m.confirmed_at IS NOT NULL
               WHERE u.staff_role = 'super_admin' AND u.status = 'active'")
num "$ready"
if [ "$ready" = 0 ]; then
  sid=$(OWNER "SELECT id FROM voxbazaar.users WHERE staff_role = 'super_admin' AND status = 'active' ORDER BY id LIMIT 1")
  if [ -n "$sid" ]; then
    tok=$(OWNER "SELECT voxbazaar.operator_issue_staff_enrollment('$sid', 'Local disposable replica: operator steps before 0010')")
  else
    sid=usr_local_super_admin
    tok=$(OWNER "SELECT enrollment_token FROM voxbazaar.bootstrap_super_admin('$sid', 'local-super-admin@example.test', '$HASH', 'Local Super Admin')")
  fi
  sec=$(P vb_app -c "SELECT secret_base32 FROM voxbazaar.staff_mfa_begin('$tok')")
  [ "$(P vb_app -c "SELECT voxbazaar.staff_mfa_confirm('$tok', '$(totp "$sec")')")" = t ] || { echo "operator step A failed" >&2; exit 1; }
  echo "operator step A: Super Admin $sid enrolled with a second factor"
fi
sent=$(OWNER "SELECT count(*) FROM voxbazaar.mail_outbox WHERE template = 'password_reset' AND sent_at > now() - interval '24 hours'")
num "$sent"
if [ "$sent" = 0 ]; then
  email=$(OWNER "SELECT u.email FROM voxbazaar.users u JOIN voxbazaar.staff_mfa m ON m.user_id = u.id AND m.confirmed_at IS NOT NULL
                 WHERE u.staff_role = 'super_admin' AND u.status = 'active' ORDER BY u.id LIMIT 1")
  OWNER "SELECT voxbazaar.request_password_reset('$email')" >/dev/null
  c=$(P vb_mailer -F' ' -c "SELECT id, claim_token FROM voxbazaar.claim_outbox(1)")
  [ "$(P vb_mailer -c "SELECT voxbazaar.complete_outbox(${c%% *}, '${c#* }')")" = t ] || { echo "operator step B failed" >&2; exit 1; }
  echo "operator step B: canary reset mail delivered"
fi
