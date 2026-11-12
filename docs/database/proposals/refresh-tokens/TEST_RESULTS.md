# Refresh-token remediation (0009a/0009b): test results

Run: 2026-11-12 with `run-tests.sh` on a new local PostgreSQL 16 cluster (pgcrypto in schema `extensions`). Depends on AUD-01 0008a/0008b. Drafts: 0009a `492d6314a23722f173d551a7d1ca313032d404c4f007fa2f899c5dc448dadbd7`, 0009b `78b85f9ff5e85bedf94ef21a3b4ac8e6a56b298bbe132d63c851942b490ff31d`. No hosted database was contacted.

```
== Setup: 0001-0007, existing accounts, pgcrypto in schema extensions, AUD-01 0008a, staff enrolled
== Stage 1: 0009a (additive)
PASS M01 0009a refuses until the operator has created role vb_mailer
PASS M02 0009a applies over existing data
PASS C01/A | stage=A | role=vb_app | expect=ok | Legacy issueRefresh INSERT (30 days) still works after 0009a
PASS C02/A | stage=A | role=vb_app | expect=ok | Legacy rotateRefresh UPDATE still works after 0009a
PASS C03/A | stage=A | role=vb_app | expect=ok | Legacy reset-link INSERT (1 hour) still works after 0009a (closed by 0009b)
PASS G01/A | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT02 closed: a 100-year session is refused (even for the owner)
    -> ERROR:  VBX_TOKEN_POLICY: token lifetime outside policy
PASS G02/A | stage=AB | role=vb_migrator | expect=ok | RT02 closed: a backdated creation time is replaced by now()
PASS G03/A | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | Unknown token kinds are refused
    -> ERROR:  VBX_TOKEN_POLICY: unknown token kind xx_g03
PASS G04/A | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT04 closed: a revoked session cannot be revived
    -> ERROR:  VBX_TOKEN_POLICY: a token can only be revoked, once
PASS G05/A | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | A reset link longer than 1 hour is refused
    -> ERROR:  VBX_TOKEN_POLICY: token lifetime outside policy
PASS N01/A | stage=AB | role=vb_app | expect=ok | Registration returns a session; rotation replaces it; the old token no longer works
PASS N02/A | stage=AB | role=vb_app | expect=ok | Login with the right password returns a session
PASS N03/A | stage=AB | role=vb_app | expect=ok | RT01 closed: a wrong password gives no session
PASS N04/A | stage=AB | role=vb_app | expect=ok | RT01 closed: naming another account (here a Super Admin) without its password gives no session
PASS N06/A | stage=AB | role=vb_app | expect=ok | Ten wrong passwords lock password login for 15 minutes, even with the right password
PASS N07/A | stage=AB | role=vb_app | expect=ok | Logout revokes the session; it cannot be rotated afterwards
PASS N08/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read password-reset tokens
    -> ERROR:  permission denied for table password_resets
PASS N09/A | stage=AB | role=vb_app | expect=error (permission denied) | RT03 closed: vb_app cannot read the mail outbox (where reset tokens wait for the mailer)
    -> ERROR:  permission denied for table mail_outbox
PASS N10/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read password verifiers
    -> ERROR:  permission denied for table user_credentials
PASS N11/A | stage=AB | role=vb_app | expect=ok | RT03 closed: requesting a reset returns nothing to the API
PASS N12/A | stage=AB | role=vb_migrator | expect=ok | Reset flow: request, mailer claims the link, password changed once, every session ended
PASS N13/A | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | A reset link works only once
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS N14/A | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | An expired reset link is refused
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS N15/A | stage=AB | role=vb_migrator | expect=ok | At most 3 reset links per account per hour; a new link revokes the previous one
PASS N16/A | stage=AB | role=vb_migrator | expect=ok | An unknown email creates nothing and raises nothing (no account enumeration)
PASS N17/A | stage=AB | role=vb_app | expect=ok | Long passwords are not truncated (bcrypt over SHA-256): a change after byte 72 is a different password
PASS N18/A | stage=AB | role=vb_app | expect=error (VBX_INVALID) | The password policy is enforced in the database
    -> ERROR:  VBX_INVALID: password must be 8-256 characters with a letter and a number
PASS N19/A | stage=AB | role=vb_mailer | expect=error (permission denied) | The mail worker cannot read accounts
    -> ERROR:  permission denied for table users
PASS N20/A | stage=AB | role=vb_mailer | expect=error (permission denied) | The mail worker cannot create reset links
    -> ERROR:  permission denied for function request_password_reset
PASS N21/A | stage=AB | role=vb_app | expect=error (permission denied) | The API cannot take mail from the outbox
    -> ERROR:  permission denied for function claim_outbox
PASS N22/A | stage=AB | role=vb_migrator | expect=ok | At most 20 active sessions per account; the oldest are revoked
PASS N23/A | stage=AB | role=vb_migrator | expect=ok | A disabled account with the right password gets no session
PASS N24/A | stage=AB | role=vb_migrator | expect=ok | A session of an account disabled later cannot be rotated
# stage A cases total=31 pass=31 fail=0
== Transition: existing accounts get a database password verifier
PASS M03 0009b refuses while active accounts have no verifier
PASS M04 AUD-01 0008b applies
PASS M05 0009b applies
== Stage 3 cases
PASS G01/B | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT02 closed: a 100-year session is refused (even for the owner)
    -> ERROR:  VBX_TOKEN_POLICY: token lifetime outside policy
PASS G02/B | stage=AB | role=vb_migrator | expect=ok | RT02 closed: a backdated creation time is replaced by now()
PASS G03/B | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | Unknown token kinds are refused
    -> ERROR:  VBX_TOKEN_POLICY: unknown token kind xx_g03
PASS G04/B | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT04 closed: a revoked session cannot be revived
    -> ERROR:  VBX_TOKEN_POLICY: a token can only be revoked, once
PASS G05/B | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | A reset link longer than 1 hour is refused
    -> ERROR:  VBX_TOKEN_POLICY: token lifetime outside policy
PASS N01/B | stage=AB | role=vb_app | expect=ok | Registration returns a session; rotation replaces it; the old token no longer works
PASS N02/B | stage=AB | role=vb_app | expect=ok | Login with the right password returns a session
PASS N03/B | stage=AB | role=vb_app | expect=ok | RT01 closed: a wrong password gives no session
PASS N04/B | stage=AB | role=vb_app | expect=ok | RT01 closed: naming another account (here a Super Admin) without its password gives no session
PASS N06/B | stage=AB | role=vb_app | expect=ok | Ten wrong passwords lock password login for 15 minutes, even with the right password
PASS N07/B | stage=AB | role=vb_app | expect=ok | Logout revokes the session; it cannot be rotated afterwards
PASS N08/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read password-reset tokens
    -> ERROR:  permission denied for table password_resets
PASS N09/B | stage=AB | role=vb_app | expect=error (permission denied) | RT03 closed: vb_app cannot read the mail outbox (where reset tokens wait for the mailer)
    -> ERROR:  permission denied for table mail_outbox
PASS N10/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read password verifiers
    -> ERROR:  permission denied for table user_credentials
PASS N11/B | stage=AB | role=vb_app | expect=ok | RT03 closed: requesting a reset returns nothing to the API
PASS N12/B | stage=AB | role=vb_migrator | expect=ok | Reset flow: request, mailer claims the link, password changed once, every session ended
PASS N13/B | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | A reset link works only once
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS N14/B | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | An expired reset link is refused
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS N15/B | stage=AB | role=vb_migrator | expect=ok | At most 3 reset links per account per hour; a new link revokes the previous one
PASS N16/B | stage=AB | role=vb_migrator | expect=ok | An unknown email creates nothing and raises nothing (no account enumeration)
PASS N17/B | stage=AB | role=vb_app | expect=ok | Long passwords are not truncated (bcrypt over SHA-256): a change after byte 72 is a different password
PASS N18/B | stage=AB | role=vb_app | expect=error (VBX_INVALID) | The password policy is enforced in the database
    -> ERROR:  VBX_INVALID: password must be 8-256 characters with a letter and a number
PASS N19/B | stage=AB | role=vb_mailer | expect=error (permission denied) | The mail worker cannot read accounts
    -> ERROR:  permission denied for table users
PASS N20/B | stage=AB | role=vb_mailer | expect=error (permission denied) | The mail worker cannot create reset links
    -> ERROR:  permission denied for function request_password_reset
PASS N21/B | stage=AB | role=vb_app | expect=error (permission denied) | The API cannot take mail from the outbox
    -> ERROR:  permission denied for function claim_outbox
PASS N22/B | stage=AB | role=vb_migrator | expect=ok | At most 20 active sessions per account; the oldest are revoked
PASS N23/B | stage=AB | role=vb_migrator | expect=ok | A disabled account with the right password gets no session
PASS N24/B | stage=AB | role=vb_migrator | expect=ok | A session of an account disabled later cannot be rotated
PASS N25/B | stage=B | role=vb_app | expect=ok | Staff sign-in end to end: password in the database, then the TOTP second factor
PASS R01/B | stage=B | role=vb_app | expect=error (permission denied) | RT01 closed: vb_app cannot insert a login session
    -> ERROR:  permission denied for table refresh_tokens
PASS R02/B | stage=B | role=vb_app | expect=error (permission denied) | RT03 closed: vb_app cannot insert a reset token
    -> ERROR:  permission denied for table refresh_tokens
PASS R03/B | stage=B | role=vb_app | expect=error (permission denied) | RT05 closed: vb_app cannot read token hashes
    -> ERROR:  permission denied for table refresh_tokens
PASS R04/B | stage=B | role=vb_app | expect=error (permission denied) | RT04 closed: vb_app cannot update tokens
    -> ERROR:  permission denied for table refresh_tokens
PASS R05/B | stage=B | role=vb_app | expect=error (permission denied) | The old pr_-token reset path (0008a reset_password) is closed
    -> ERROR:  permission denied for function reset_password
# stage B cases total=34 pass=34 fail=0
== E01 end-to-end password reset with the real roles (API = vb_app, mail worker = vb_mailer)
PASS E01 only the mail worker saw the link; reset worked; old session ended; new password signs in; no token left in the outbox
== The original RT probes, now as vb_app after 0009b
PASS RT01 now refused: permission denied for table refresh_tokens
PASS RT02 now refused: permission denied for table refresh_tokens
PASS RT03 now refused: permission denied for table refresh_tokens
PASS RT04 now refused: permission denied for table refresh_tokens
```
