# Auth candidate migrations (0008–0011) and the inert draft 0012a: test results

Run: 2026-11-16 09:52–09:54 (before the owner's 10:01 decision; no SQL run since: EXECUTION_RECORD_0012A.md), revision 10 (local, not pushed), on new local PostgreSQL 16 clusters (pgcrypto in schema `extensions`, as on Supabase; `TEMPORARY` revoked from `PUBLIC` for the executor's strict local policy). Each cluster was deleted afterwards. No hosted database was contacted. The revision 8 results stay in the history of this file at the frozen tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`, the revision 9 results at tree `6b035ebef8895b79aa371af57ae7ab5c0a9f879d`.

| Suite | Result |
| --- | --- |
| `run-tests.sh` (0008–0011, unchanged candidates; policy v4 and the extended verifier list in force) | **339 PASS, 0 FAIL** (exit 0), the same as revision 9 |
| `run-tests-0012a.sh` (inert draft 0012a on top of 0011, then reversed) | **31 PASS, 0 FAIL** (exit 0); RT01 still reproducible by design (INFO) |
| `bun test test/migration-policy.test.ts` (SQL policy v4, 32 L-1 cases + 23 bypass-variant controls after the cross-check) | **144 pass, 0 fail**; the frozen revision 8 file (89 cases) and the base file (31) also pass against v4 |

- **Forward steps** are applied by the repository's own executor (`executor/apply-candidates.ts`), which requires the disposable enrollment marker.
- **Reverse steps** are the operator scripts.
- Each case line shows `id/stage`: A = after 0008 + 0009, B = after 0010, C = after 0011. Error cases show the database's message.

Since revision 10 the runners are stored as `*.draft.txt` and are run only from a temporary copy (handoff/SQL_GUARD_CORRECTION.md §4). The outputs below are of the same files, byte for byte.

## run-tests.sh

```
== Baseline 0001-0007 with existing accounts and sessions; operator creates vb_mailer
PASS PV0007 privileges equal the reviewed allow-list baseline-0007.txt (198 lines)
INFO H01 today vb_app can make a buyer Super Admin with one UPDATE
INFO H03 today vb_app can mint a 100-year session for a Super Admin
== 0008 (staff identity, additive)
PASS M-1 offline: candidate checksums pinned and the repository SQL policy accepts 0008-0011
PASS M-2 the candidate executor refuses a cluster not enrolled for this token (F12)
PASS M00 0008 refuses without pgcrypto in schema extensions (nothing recorded)
PASS T00 test TOTP helper matches the RFC 6238 SHA-1 vectors
PASS M01 0008 refuses while a user points at a shop they do not own
PASS M02 the real executor applies 0008 over existing valid accounts and records it
PASS PV0008 privileges equal the reviewed allow-list baseline-0008.txt (262 lines)
PASS SF0008 staff functions derive the actor from an MFA-bound staff session; sources equal the reviewed pins (12): checked 11 functions executable by vb_app (11 SECURITY DEFINER), 5 staff functions
PASS T03 staff_actor permissions equal packages/shared PERMISSIONS: staff:manage=super_admin users:manage=super_admin,support sellers:review=moderator,super_admin 
PASS T01 draft TOTP and base32 match RFC 6238 and RFC 4648
== 0009 (sessions, throttle, reset outbox, additive)
PASS M03 0009 refuses until the operator has created vb_mailer
PASS M04 0009 applies over existing tokens (backfilled into sessions)
PASS PV0009 privileges equal the reviewed allow-list baseline-0009.txt (334 lines)
PASS SF0009 staff functions derive the actor from an MFA-bound staff session; sources equal the reviewed pins (21): checked 20 functions executable by vb_app (20 SECURITY DEFINER), 5 staff functions
PASS M05 0010 refuses while no Super Admin has a second factor
== Transition: existing staff enroll a second factor
PASS T02 SQL test helper and Python hmac compute the same code
== Stage A: after 0008 + 0009, before 0010 (legacy API and new functions side by side)
PASS B01/A | stage=AB | role=vb_migrator | expect=error (VBX_FORBIDDEN) | Operator bootstrap is refused once a Super Admin exists
    -> ERROR:  VBX_FORBIDDEN: a Super Admin already exists
PASS B02/A | stage=AB | role=vb_migrator | expect=ok | Operator bootstrap works on a system with no Super Admin and returns an enrollment link (simulated, rolled back)
PASS C01/A | stage=A | role=vb_app | expect=ok | Legacy register INSERT still works after 0008a
PASS C02/A | stage=A | role=vb_app | expect=ok | Legacy seller apply (INSERT shop, UPDATE role + shop_id) still works after 0008a
PASS C03/A | stage=A | role=vb_app | expect=ok | Legacy staff INSERT (role admin + staff_role) still works after 0008a
PASS C04/A | stage=A | role=vb_app | expect=ok | Legacy status UPDATE still works after 0008a
PASS C05/A | stage=A | role=vb_app | expect=ok | Legacy password UPDATE still works after 0008a
PASS C06/A | stage=A | role=vb_app | expect=ok | Legacy staff role UPDATE still works after 0008a
PASS C07/A | stage=A | role=vb_app | expect=ok | Before 0010 the legacy admin shop-review statements still work (API rollback stays possible)
PASS F01/A | stage=AB | role=vb_app | expect=ok | Seller apply as a new visitor: register, create shop, become seller
PASS F02/A | stage=AB | role=vb_app | expect=ok | Seller apply as a signed-in buyer
PASS F03/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Cannot become seller of someone else's shop
    -> ERROR:  VBX_FORBIDDEN: shop aud_shop_a is not owned by user aud_applicant
PASS F04/A | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | A seller cannot take a second shop
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS F05/A | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | Staff cannot become sellers
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS F06/A | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | A disabled account cannot become a seller
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS O01/A | stage=AB | role=vb_migrator | expect=error (users_shop_owned_fk) | Even the owner cannot point a user at a shop they do not own
    -> ERROR:  insert or update on table "users" violates foreign key constraint "users_shop_owned_fk"
PASS O02/A | stage=AB | role=vb_migrator | expect=error (users_staff_role_matches_role) | Admin without staff role is impossible
    -> ERROR:  new row for relation "users" violates check constraint "users_staff_role_matches_role"
PASS O03/A | stage=AB | role=vb_migrator | expect=error (users_seller_has_shop) | Seller without a shop is impossible
    -> ERROR:  new row for relation "users" violates check constraint "users_seller_has_shop"
PASS O04/A | stage=AB | role=vb_app | expect=error (users_password_hash_format) | A non-argon2id password hash is rejected
    -> ERROR:  new row for relation "users" violates check constraint "users_password_hash_format"
PASS W01/A | stage=AB | role=vb_app | expect=ok | Super Admin creates a Moderator; the Moderator enrolls a second factor and signs in
PASS W02/A | stage=AB | role=vb_app | expect=ok | Super Admin promotes an active buyer to Support with a reason; an enrollment link is issued
PASS W03/A | stage=AB | role=vb_app | expect=ok | Promoting a DISABLED account does not re-activate it (owner policy)
PASS W04/A | stage=AB | role=vb_app | expect=ok | Super Admin explicitly re-activates a disabled staff account, with a reason
PASS W05/A | stage=AB | role=vb_app | expect=ok | Support disables a seller with a reason; sessions revoked, reason audited (owner policy)
PASS W06/A | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Support cannot disable a seller without a reason
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W07/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot disable a staff account
    -> ERROR:  VBX_FORBIDDEN: only a Super Admin can change a staff account
PASS W08/A | stage=AB | role=vb_app | expect=ok | Support re-enables a disabled buyer with a reason
PASS W09/A | stage=AB | role=vb_app | expect=ok | Super Admin removes staff access: Moderator becomes buyer, session and second factor removed
PASS W10/A | stage=AB | role=vb_app | expect=ok | Lost device: Super Admin resets Support's second factor; new enrollment works
PASS W11/A | stage=AB | role=vb_app | expect=error (VBX_SELF_CHANGE) | Nobody changes their own role
    -> ERROR:  VBX_SELF_CHANGE: you cannot change your own account
PASS W12/A | stage=AB | role=vb_app | expect=error (VBX_IS_SELLER) | A seller account cannot become staff
    -> ERROR:  VBX_IS_SELLER: seller accounts cannot be staff
PASS W13/A | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Role changes need a reason
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W14/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A promoted but still disabled account cannot start second-factor enrollment
    -> ERROR:  VBX_FORBIDDEN: account is not active staff
PASS W15/A | stage=AB | role=vb_migrator | expect=ok | Recovery: the operator restarts a Super Admin's lost second factor with a reason; old session ends, new enrollment works
PASS W16/A | stage=AB | role=vb_migrator | expect=error (VBX_REASON_REQUIRED) | Recovery of an enrolled account is refused without a reason
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W17/A | stage=AB | role=vb_app | expect=ok | Support disables a buyer with a reason; the reason is audited (owner decision 1)
PASS W18/A | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Support cannot disable a buyer without a reason
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W19/A | stage=AB | role=vb_app | expect=ok | Moderator approves a shop with the digest of the submission they reviewed: shop approved, verification verified, audited
PASS W20/A | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Rejecting or suspending a shop needs a reason the seller will see
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W21/A | stage=AB | role=vb_app | expect=ok | Super Admin suspends with a reason and features a shop; status unchanged when only featuring
PASS W22/A | stage=AB | role=vb_app | expect=error (VBX_STALE) | F1: approval refused when the seller replaced the data after the reviewer looked at it
    -> ERROR:  VBX_STALE: the verification changed since it was reviewed; reload it
PASS W23/A | stage=AB | role=vb_app | expect=error (VBX_ALREADY_VERIFIED) | F1: verified identity data cannot be replaced by the seller
    -> ERROR:  VBX_ALREADY_VERIFIED: verified data can only be changed through Marketplace Admin
PASS X01/A | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A made-up session token is refused
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X02/A | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | Passing a Super Admin user id where the session token goes is refused
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X03/A | stage=AB | role=vb_app | expect=ok | A Super Admin id with a guessed code opens no session
PASS X04/A | stage=AB | role=vb_app | expect=ok | A Super Admin id with ANOTHER staff member's valid code opens no session
PASS X05/A | stage=AB | role=vb_app | expect=ok | A code is accepted once: replaying the same code opens no second session
PASS X06/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A Moderator session cannot create staff
    -> ERROR:  VBX_FORBIDDEN: moderator may not perform this change
PASS X07/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A Support session cannot change staff roles
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X08/A | stage=AB | role=vb_migrator | expect=error (VBX_STAFF_SESSION_INVALID) | An expired session is refused (8 h absolute)
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X09/A | stage=AB | role=vb_migrator | expect=error (VBX_STAFF_SESSION_INVALID) | An idle session is refused (30 min)
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X10/A | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A closed session is refused
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X11/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A demoted Super Admin's open session loses the right at once
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X12/A | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A disabled staff member's open session stops working at once
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X13/A | stage=AB | role=vb_app | expect=ok | Five wrong codes lock the second factor; the right code is then refused too
PASS X14/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read second-factor secrets
    -> ERROR:  permission denied for table staff_mfa
PASS X15/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot insert a staff session
    -> ERROR:  permission denied for table staff_sessions
PASS X16/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot call the internal actor check
    -> ERROR:  permission denied for function staff_actor
PASS X17/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot bootstrap a Super Admin
    -> ERROR:  permission denied for function bootstrap_super_admin
PASS X18/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot issue operator enrollment links
    -> ERROR:  permission denied for function operator_issue_staff_enrollment
PASS X19/A | stage=AB | role=vb_app | expect=ok | A staff account without a confirmed second factor cannot open a session
PASS X20/A | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | An enrollment secret is shown only once
    -> ERROR:  VBX_INVALID_TOKEN: enrollment link is invalid, expired or already used
PASS X21/A | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | After a second-factor reset, the staff member's open session stops working
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X22/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot reset a staff member's second factor (staff credentials are outside Support's authority)
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X23/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot create staff accounts
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X24/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot re-enable a disabled staff account
    -> ERROR:  VBX_FORBIDDEN: only a Super Admin can change a staff account
PASS X25/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support (no sellers:review permission) cannot review shops
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X26/A | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | review_shop with a forged or a plain login token is refused
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X27/A | stage=AB | role=vb_app | expect=error (permission denied for function open_staff_session) | F6: the 0008 two-argument staff sign-in (no login session) is closed after 0009
    -> ERROR:  permission denied for function open_staff_session
PASS X28/A | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | F6: staff sign-in refuses another user's login session, and logging out ends the staff session
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X29/A | stage=AB | role=vb_migrator | expect=ok | F7: after a lock expires, one wrong code does not lock the second factor again; the right code works
# aud-01 stage A: total=71 pass=71 fail=0
PASS E00/A | stage=AB | role=vb_app | expect=error (permission denied for function request_password_reset) | Before the 0011 cutover vb_app cannot queue reset links (no mail worker yet)
    -> E00.sql:4: ERROR:  permission denied for function request_password_reset
PASS E02/A | stage=AB | role=vb_migrator | expect=ok | Unknown email: same empty result, nothing queued (no enumeration)
PASS E03/A | stage=AB | role=vb_app | expect=error (permission denied) | RT03 fix: vb_app cannot read reset links
    -> E03.sql:4: ERROR:  permission denied for table password_resets
PASS E04/A | stage=AB | role=vb_app | expect=error (permission denied) | RT03 fix: vb_app cannot read the mail outbox
    -> E04.sql:4: ERROR:  permission denied for table mail_outbox
PASS E05/A | stage=AB | role=vb_migrator | expect=ok | Reset flow: request, worker claims, new Argon2id hash stored, every session and staff session ended, throttle cleared
PASS E06/A | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | A reset link works only once
    -> E06.sql:8: ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS E07/A | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | An expired reset link is refused
    -> E07.sql:8: ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS E08/A | stage=AB | role=vb_migrator | expect=ok | At most 3 links per hour; only the newest works; a legitimate first request always succeeds
PASS E10/A | stage=AB | role=vb_migrator | expect=ok | Worker crash after claim: the mail is not re-offered during the 5-minute lease, then it is
PASS E11/A | stage=AB | role=vb_migrator | expect=ok | A failed send is recorded and re-offered at once
PASS E12/A | stage=AB | role=vb_migrator | expect=ok | After 5 failed attempts the mail is dead: token cleared, audited, never offered again
PASS E13/A | stage=AB | role=vb_migrator | expect=ok | A link older than 1 hour is never sent; its token is cleared
PASS E14/A | stage=AB | role=vb_migrator | expect=ok | Confirming a send clears the token; a second confirmation changes nothing
PASS E15/A | stage=AB | role=vb_mailer | expect=error (permission denied) | Mail worker isolation: cannot read accounts
    -> E15.sql:4: ERROR:  permission denied for table users
PASS E16/A | stage=AB | role=vb_mailer | expect=error (permission denied) | Mail worker isolation: cannot read reset links or sessions
    -> E16.sql:4: ERROR:  permission denied for table password_resets
PASS E17/A | stage=AB | role=vb_mailer | expect=error (permission denied) | Mail worker isolation: cannot create reset links
    -> E17.sql:4: ERROR:  permission denied for function request_password_reset
PASS E18/A | stage=AB | role=vb_app | expect=error (permission denied) | The API cannot take mail from the outbox
    -> E18.sql:4: ERROR:  permission denied for function claim_outbox
PASS E19/A | stage=AB | role=vb_app | expect=error (permission denied for function complete_password_reset) | Before the 0011 cutover vb_app cannot complete a reset either
    -> E19.sql:4: ERROR:  permission denied for function complete_password_reset
PASS E21/A | stage=AB | role=vb_migrator | expect=ok | F11: after the lease is taken over, the first worker's claim token can neither complete nor fail the mail
PASS G01/A | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT02: a 100-year token is refused (even for the owner)
    -> ERROR:  VBX_TOKEN_POLICY: token lifetime outside policy
PASS G02/A | stage=AB | role=vb_migrator | expect=ok | RT02: a backdated creation time is replaced by now()
PASS G03/A | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | Unknown token kinds are refused
    -> ERROR:  VBX_TOKEN_POLICY: unknown token kind xx_g03
PASS G04/A | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT04: a revoked token cannot be revived
    -> ERROR:  VBX_TOKEN_POLICY: a token can only be revoked, once
PASS G05/A | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | A reset token longer than 1 hour is refused
    -> ERROR:  VBX_TOKEN_POLICY: token lifetime outside policy
PASS K01/A | stage=AB | role=vb_app | expect=ok | Two tabs refresh at once: the late duplicate gets nothing, the session survives
PASS K02/A | stage=AB | role=vb_migrator | expect=ok | Reuse of a rotated token after 10 s is treated as theft: the whole session is revoked
PASS K03/A | stage=AB | role=vb_app | expect=ok | Logout with the current token ends the session
PASS K04/A | stage=AB | role=vb_app | expect=ok | P1 fix: logout with an already-rotated token also kills the token a racing refresh issued
PASS K05/A | stage=AB | role=vb_app | expect=ok | Two devices are independent: logging out one leaves the other signed in
PASS K06/A | stage=AB | role=vb_app | expect=ok | Sign out everywhere ends every device
PASS K07/A | stage=AB | role=vb_migrator | expect=ok | A disabled account cannot refresh; its session is revoked
PASS K08/A | stage=AB | role=vb_migrator | expect=ok | An expired token cannot refresh
PASS K09/A | stage=AB | role=vb_migrator | expect=ok | Session cap: the 21st sign-in revokes the oldest session; the newest works
PASS K10/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | No session for a disabled account
    -> ERROR:  VBX_FORBIDDEN: no session for this account
PASS K11/A | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | No session for an unknown account id
    -> ERROR:  VBX_FORBIDDEN: no session for this account
PASS K12/A | stage=AB | role=vb_migrator | expect=ok | Lineage is recorded: each rotation links the old token to its replacement
PASS K13/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read or edit sessions directly
    -> ERROR:  permission denied for table login_sessions
PASS K14/A | stage=AB | role=vb_app | expect=ok | A random string never refreshes or logs anything out
PASS K15/A | stage=AB | role=vb_app | expect=ok | Access tokens end at logout: the sid validates before and fails immediately after
PASS K16/A | stage=AB | role=vb_app | expect=ok | Inside the 10-second window nothing restores a logged-out session: neither the old nor the new token, nor the sid
PASS K17/A | stage=AB | role=vb_app | expect=ok | A sid only validates together with its own user (sub)
PASS K18/A | stage=AB | role=vb_migrator | expect=ok | Disabling an account ends its access tokens at once
PASS K19/A | stage=AB | role=vb_migrator | expect=ok | Theft detection (reuse after 10 s) ends access tokens of that session at once
PASS K20/A | stage=AB | role=vb_migrator | expect=ok | A completed password reset ends every access token
PASS K21/A | stage=AB | role=vb_app | expect=ok | Sign out everywhere ends the access tokens of every device
PASS K22/A | stage=AB | role=vb_app | expect=ok | A legitimate refresh keeps the same sid valid and returns the same session id
PASS K23/A | stage=AB | role=vb_migrator | expect=ok | The session cap ends the access tokens of the session it revokes
PASS K24/A | stage=AB | role=vb_migrator | expect=ok | Session revocation amendment: disable then re-enable never revives an old session or access token
PASS K26/A | stage=AB | role=vb_migrator | expect=ok | F10: a sign-in checked against the old password hash gets no session once the password changed
PASS K27/A | stage=AB | role=vb_app | expect=ok | Backend contract: a staff account's access token is valid only with a live staff session bound to that login; staff_token_bound checks the pairing
PASS K28/A | stage=AB | role=vb_migrator | expect=error (VBX_SESSION_IMMUTABLE) | Backend amendment: a revoked session cannot be revived, even by the owner role
    -> ERROR:  VBX_SESSION_IMMUTABLE: a session keeps its identity and a revocation is final
PASS K29/A | stage=AB | role=vb_migrator | expect=ok | Backend amendment: any password change ends every session at once (also outside complete_password_reset)
PASS K30/A | stage=AB | role=vb_app | expect=ok | Backend contract: session_for_refresh returns the session of a live refresh token, nothing after rotation or logout
PASS Q01/A | stage=AB | role=vb_app | expect=ok | A legitimate user who mistypes 3 times then signs in: allowed, and the counter is cleared
PASS Q02/A | stage=AB | role=vb_app | expect=error (VBX_LOCKED) | After 10 failures in 15 minutes sign-in is locked, even with the right password
    -> ERROR:  VBX_LOCKED: too many failed sign-ins; try again later
PASS Q03/A | stage=AB | role=vb_migrator | expect=ok | The lock expires after 15 minutes
PASS Q04/A | stage=AB | role=vb_app | expect=ok | Unknown emails behave exactly like known ones (no account enumeration)
PASS Q05/A | stage=AB | role=vb_migrator | expect=ok | Failures older than 15 minutes do not count
PASS Q06/A | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read or reset the throttle
    -> ERROR:  permission denied for table login_throttle
PASS Q07/A | stage=AB | role=vb_app | expect=ok | Email case and spaces do not split the counter
PASS Y01/A | stage=A | role=vb_app | expect=ok | Legacy issueRefresh INSERT still works and is given its own session
PASS Y02/A | stage=A | role=vb_app | expect=ok | Legacy rotateRefresh (UPDATE then INSERT) still works
PASS Y03/A | stage=A | role=vb_app | expect=ok | Legacy logout (revoke by hash) still works
PASS Y04/A | stage=A | role=vb_app | expect=ok | Legacy reset-link INSERT (1 hour) still works and gets no session
PASS Y05/A | stage=A | role=vb_app | expect=ok | Existing tokens were backfilled into sessions and still rotate through the new function
# auth stage A: total=65 pass=65 fail=0
== L19 control: the P1 race with today's statements (rotateRefresh vs revokeRefresh), before 0010
INFO L19 reproduced: the logout matched nothing and the token issued by the racing refresh is still valid
== 0010 (revocation)
PASS M06 0010 applies once every active staff member has a second factor
PASS PV0010 privileges equal the reviewed allow-list baseline-0010.txt (336 lines)
PASS SF0010 staff functions derive the actor from an MFA-bound staff session; sources equal the reviewed pins (21): checked 20 functions executable by vb_app (20 SECURITY DEFINER), 5 staff functions
PASS M06b cutover: every session and reset link created by today's API ends at 0010 (one forced sign-in)
== Stage B: after 0010
PASS B01/B | stage=AB | role=vb_migrator | expect=error (VBX_FORBIDDEN) | Operator bootstrap is refused once a Super Admin exists
    -> ERROR:  VBX_FORBIDDEN: a Super Admin already exists
PASS B02/B | stage=AB | role=vb_migrator | expect=ok | Operator bootstrap works on a system with no Super Admin and returns an enrollment link (simulated, rolled back)
PASS F01/B | stage=AB | role=vb_app | expect=ok | Seller apply as a new visitor: register, create shop, become seller
PASS F02/B | stage=AB | role=vb_app | expect=ok | Seller apply as a signed-in buyer
PASS F03/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Cannot become seller of someone else's shop
    -> ERROR:  VBX_FORBIDDEN: shop aud_shop_a is not owned by user aud_applicant
PASS F04/B | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | A seller cannot take a second shop
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS F05/B | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | Staff cannot become sellers
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS F06/B | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | A disabled account cannot become a seller
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS O01/B | stage=AB | role=vb_migrator | expect=error (users_shop_owned_fk) | Even the owner cannot point a user at a shop they do not own
    -> ERROR:  insert or update on table "users" violates foreign key constraint "users_shop_owned_fk"
PASS O02/B | stage=AB | role=vb_migrator | expect=error (users_staff_role_matches_role) | Admin without staff role is impossible
    -> ERROR:  new row for relation "users" violates check constraint "users_staff_role_matches_role"
PASS O03/B | stage=AB | role=vb_migrator | expect=error (users_seller_has_shop) | Seller without a shop is impossible
    -> ERROR:  new row for relation "users" violates check constraint "users_seller_has_shop"
PASS O04/B | stage=AB | role=vb_app | expect=error (users_password_hash_format) | A non-argon2id password hash is rejected
    -> ERROR:  new row for relation "users" violates check constraint "users_password_hash_format"
PASS P01/B | stage=B | role=vb_app | expect=error (permission denied) | Direct role change is denied
    -> ERROR:  permission denied for table users
PASS P02/B | stage=B | role=vb_app | expect=error (permission denied) | Direct staff_role change is denied
    -> ERROR:  permission denied for table users
PASS P03/B | stage=B | role=vb_app | expect=error (permission denied) | Direct shop_id change is denied
    -> ERROR:  permission denied for table users
PASS P04/B | stage=B | role=vb_app | expect=error (permission denied) | Direct password change is denied
    -> ERROR:  permission denied for table users
PASS P05/B | stage=B | role=vb_app | expect=error (permission denied) | Direct status change is denied
    -> ERROR:  permission denied for table users
PASS P06/B | stage=B | role=vb_app | expect=error (permission denied) | INSERT with role admin is denied
    -> ERROR:  permission denied for table users
PASS P07/B | stage=B | role=vb_app | expect=error (permission denied) | INSERT with staff_role is denied
    -> ERROR:  permission denied for table users
PASS P08/B | stage=B | role=vb_app | expect=error (permission denied) | INSERT with shop_id is denied
    -> ERROR:  permission denied for table users
PASS P09/B | stage=B | role=vb_app | expect=ok | Registration still works and always creates an active buyer
PASS P10/B | stage=B | role=vb_app | expect=ok | Profile name changes still work
PASS P11/B | stage=B | role=vb_app | expect=error (permission denied) | After 0010 vb_app cannot change a shop's review status directly
    -> ERROR:  permission denied for table shops
PASS P12/B | stage=B | role=vb_app | expect=error (permission denied) | F1: after 0010 vb_app cannot change a verification directly (status or data)
    -> ERROR:  permission denied for table verifications
PASS P13/B | stage=B | role=vb_app | expect=error (permission denied) | After 0010 vb_app cannot create a shop that is already approved or featured
    -> ERROR:  permission denied for table shops
PASS P14/B | stage=B | role=vb_app | expect=ok | After 0010 the seller flows keep working: open a shop, submit verification, edit the profile
PASS W01/B | stage=AB | role=vb_app | expect=ok | Super Admin creates a Moderator; the Moderator enrolls a second factor and signs in
PASS W02/B | stage=AB | role=vb_app | expect=ok | Super Admin promotes an active buyer to Support with a reason; an enrollment link is issued
PASS W03/B | stage=AB | role=vb_app | expect=ok | Promoting a DISABLED account does not re-activate it (owner policy)
PASS W04/B | stage=AB | role=vb_app | expect=ok | Super Admin explicitly re-activates a disabled staff account, with a reason
PASS W05/B | stage=AB | role=vb_app | expect=ok | Support disables a seller with a reason; sessions revoked, reason audited (owner policy)
PASS W06/B | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Support cannot disable a seller without a reason
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W07/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot disable a staff account
    -> ERROR:  VBX_FORBIDDEN: only a Super Admin can change a staff account
PASS W08/B | stage=AB | role=vb_app | expect=ok | Support re-enables a disabled buyer with a reason
PASS W09/B | stage=AB | role=vb_app | expect=ok | Super Admin removes staff access: Moderator becomes buyer, session and second factor removed
PASS W10/B | stage=AB | role=vb_app | expect=ok | Lost device: Super Admin resets Support's second factor; new enrollment works
PASS W11/B | stage=AB | role=vb_app | expect=error (VBX_SELF_CHANGE) | Nobody changes their own role
    -> ERROR:  VBX_SELF_CHANGE: you cannot change your own account
PASS W12/B | stage=AB | role=vb_app | expect=error (VBX_IS_SELLER) | A seller account cannot become staff
    -> ERROR:  VBX_IS_SELLER: seller accounts cannot be staff
PASS W13/B | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Role changes need a reason
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W14/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A promoted but still disabled account cannot start second-factor enrollment
    -> ERROR:  VBX_FORBIDDEN: account is not active staff
PASS W15/B | stage=AB | role=vb_migrator | expect=ok | Recovery: the operator restarts a Super Admin's lost second factor with a reason; old session ends, new enrollment works
PASS W16/B | stage=AB | role=vb_migrator | expect=error (VBX_REASON_REQUIRED) | Recovery of an enrolled account is refused without a reason
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W17/B | stage=AB | role=vb_app | expect=ok | Support disables a buyer with a reason; the reason is audited (owner decision 1)
PASS W18/B | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Support cannot disable a buyer without a reason
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W19/B | stage=AB | role=vb_app | expect=ok | Moderator approves a shop with the digest of the submission they reviewed: shop approved, verification verified, audited
PASS W20/B | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Rejecting or suspending a shop needs a reason the seller will see
    -> ERROR:  VBX_REASON_REQUIRED: give a reason (5-500 characters)
PASS W21/B | stage=AB | role=vb_app | expect=ok | Super Admin suspends with a reason and features a shop; status unchanged when only featuring
PASS W22/B | stage=AB | role=vb_app | expect=error (VBX_STALE) | F1: approval refused when the seller replaced the data after the reviewer looked at it
    -> ERROR:  VBX_STALE: the verification changed since it was reviewed; reload it
PASS W23/B | stage=AB | role=vb_app | expect=error (VBX_ALREADY_VERIFIED) | F1: verified identity data cannot be replaced by the seller
    -> ERROR:  VBX_ALREADY_VERIFIED: verified data can only be changed through Marketplace Admin
PASS X01/B | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A made-up session token is refused
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X02/B | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | Passing a Super Admin user id where the session token goes is refused
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X03/B | stage=AB | role=vb_app | expect=ok | A Super Admin id with a guessed code opens no session
PASS X04/B | stage=AB | role=vb_app | expect=ok | A Super Admin id with ANOTHER staff member's valid code opens no session
PASS X05/B | stage=AB | role=vb_app | expect=ok | A code is accepted once: replaying the same code opens no second session
PASS X06/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A Moderator session cannot create staff
    -> ERROR:  VBX_FORBIDDEN: moderator may not perform this change
PASS X07/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A Support session cannot change staff roles
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X08/B | stage=AB | role=vb_migrator | expect=error (VBX_STAFF_SESSION_INVALID) | An expired session is refused (8 h absolute)
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X09/B | stage=AB | role=vb_migrator | expect=error (VBX_STAFF_SESSION_INVALID) | An idle session is refused (30 min)
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X10/B | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A closed session is refused
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X11/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A demoted Super Admin's open session loses the right at once
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X12/B | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A disabled staff member's open session stops working at once
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X13/B | stage=AB | role=vb_app | expect=ok | Five wrong codes lock the second factor; the right code is then refused too
PASS X14/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read second-factor secrets
    -> ERROR:  permission denied for table staff_mfa
PASS X15/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot insert a staff session
    -> ERROR:  permission denied for table staff_sessions
PASS X16/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot call the internal actor check
    -> ERROR:  permission denied for function staff_actor
PASS X17/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot bootstrap a Super Admin
    -> ERROR:  permission denied for function bootstrap_super_admin
PASS X18/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot issue operator enrollment links
    -> ERROR:  permission denied for function operator_issue_staff_enrollment
PASS X19/B | stage=AB | role=vb_app | expect=ok | A staff account without a confirmed second factor cannot open a session
PASS X20/B | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | An enrollment secret is shown only once
    -> ERROR:  VBX_INVALID_TOKEN: enrollment link is invalid, expired or already used
PASS X21/B | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | After a second-factor reset, the staff member's open session stops working
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X22/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot reset a staff member's second factor (staff credentials are outside Support's authority)
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X23/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot create staff accounts
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X24/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot re-enable a disabled staff account
    -> ERROR:  VBX_FORBIDDEN: only a Super Admin can change a staff account
PASS X25/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support (no sellers:review permission) cannot review shops
    -> ERROR:  VBX_FORBIDDEN: support may not perform this change
PASS X26/B | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | review_shop with a forged or a plain login token is refused
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X27/B | stage=AB | role=vb_app | expect=error (permission denied for function open_staff_session) | F6: the 0008 two-argument staff sign-in (no login session) is closed after 0009
    -> ERROR:  permission denied for function open_staff_session
PASS X28/B | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | F6: staff sign-in refuses another user's login session, and logging out ends the staff session
    -> ERROR:  VBX_STAFF_SESSION_INVALID: sign in to Marketplace Admin again
PASS X29/B | stage=AB | role=vb_migrator | expect=ok | F7: after a lock expires, one wrong code does not lock the second factor again; the right code works
# aud-01 stage B: total=78 pass=78 fail=0
PASS E00/B | stage=AB | role=vb_app | expect=error (permission denied for function request_password_reset) | Before the 0011 cutover vb_app cannot queue reset links (no mail worker yet)
    -> E00.sql:4: ERROR:  permission denied for function request_password_reset
PASS E02/B | stage=AB | role=vb_migrator | expect=ok | Unknown email: same empty result, nothing queued (no enumeration)
PASS E03/B | stage=AB | role=vb_app | expect=error (permission denied) | RT03 fix: vb_app cannot read reset links
    -> E03.sql:4: ERROR:  permission denied for table password_resets
PASS E04/B | stage=AB | role=vb_app | expect=error (permission denied) | RT03 fix: vb_app cannot read the mail outbox
    -> E04.sql:4: ERROR:  permission denied for table mail_outbox
PASS E05/B | stage=AB | role=vb_migrator | expect=ok | Reset flow: request, worker claims, new Argon2id hash stored, every session and staff session ended, throttle cleared
PASS E06/B | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | A reset link works only once
    -> E06.sql:8: ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS E07/B | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | An expired reset link is refused
    -> E07.sql:8: ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS E08/B | stage=AB | role=vb_migrator | expect=ok | At most 3 links per hour; only the newest works; a legitimate first request always succeeds
PASS E10/B | stage=AB | role=vb_migrator | expect=ok | Worker crash after claim: the mail is not re-offered during the 5-minute lease, then it is
PASS E11/B | stage=AB | role=vb_migrator | expect=ok | A failed send is recorded and re-offered at once
PASS E12/B | stage=AB | role=vb_migrator | expect=ok | After 5 failed attempts the mail is dead: token cleared, audited, never offered again
PASS E13/B | stage=AB | role=vb_migrator | expect=ok | A link older than 1 hour is never sent; its token is cleared
PASS E14/B | stage=AB | role=vb_migrator | expect=ok | Confirming a send clears the token; a second confirmation changes nothing
PASS E15/B | stage=AB | role=vb_mailer | expect=error (permission denied) | Mail worker isolation: cannot read accounts
    -> E15.sql:4: ERROR:  permission denied for table users
PASS E16/B | stage=AB | role=vb_mailer | expect=error (permission denied) | Mail worker isolation: cannot read reset links or sessions
    -> E16.sql:4: ERROR:  permission denied for table password_resets
PASS E17/B | stage=AB | role=vb_mailer | expect=error (permission denied) | Mail worker isolation: cannot create reset links
    -> E17.sql:4: ERROR:  permission denied for function request_password_reset
PASS E18/B | stage=AB | role=vb_app | expect=error (permission denied) | The API cannot take mail from the outbox
    -> E18.sql:4: ERROR:  permission denied for function claim_outbox
PASS E19/B | stage=AB | role=vb_app | expect=error (permission denied for function complete_password_reset) | Before the 0011 cutover vb_app cannot complete a reset either
    -> E19.sql:4: ERROR:  permission denied for function complete_password_reset
PASS E21/B | stage=AB | role=vb_migrator | expect=ok | F11: after the lease is taken over, the first worker's claim token can neither complete nor fail the mail
PASS G01/B | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT02: a 100-year token is refused (even for the owner)
    -> ERROR:  VBX_TOKEN_POLICY: token lifetime outside policy
PASS G02/B | stage=AB | role=vb_migrator | expect=ok | RT02: a backdated creation time is replaced by now()
PASS G03/B | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | Unknown token kinds are refused
    -> ERROR:  VBX_TOKEN_POLICY: unknown token kind xx_g03
PASS G04/B | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT04: a revoked token cannot be revived
    -> ERROR:  VBX_TOKEN_POLICY: a token can only be revoked, once
PASS G05/B | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | A reset token longer than 1 hour is refused
    -> ERROR:  VBX_TOKEN_POLICY: token lifetime outside policy
PASS K01/B | stage=AB | role=vb_app | expect=ok | Two tabs refresh at once: the late duplicate gets nothing, the session survives
PASS K02/B | stage=AB | role=vb_migrator | expect=ok | Reuse of a rotated token after 10 s is treated as theft: the whole session is revoked
PASS K03/B | stage=AB | role=vb_app | expect=ok | Logout with the current token ends the session
PASS K04/B | stage=AB | role=vb_app | expect=ok | P1 fix: logout with an already-rotated token also kills the token a racing refresh issued
PASS K05/B | stage=AB | role=vb_app | expect=ok | Two devices are independent: logging out one leaves the other signed in
PASS K06/B | stage=AB | role=vb_app | expect=ok | Sign out everywhere ends every device
PASS K07/B | stage=AB | role=vb_migrator | expect=ok | A disabled account cannot refresh; its session is revoked
PASS K08/B | stage=AB | role=vb_migrator | expect=ok | An expired token cannot refresh
PASS K09/B | stage=AB | role=vb_migrator | expect=ok | Session cap: the 21st sign-in revokes the oldest session; the newest works
PASS K10/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | No session for a disabled account
    -> ERROR:  VBX_FORBIDDEN: no session for this account
PASS K11/B | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | No session for an unknown account id
    -> ERROR:  VBX_FORBIDDEN: no session for this account
PASS K12/B | stage=AB | role=vb_migrator | expect=ok | Lineage is recorded: each rotation links the old token to its replacement
PASS K13/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read or edit sessions directly
    -> ERROR:  permission denied for table login_sessions
PASS K14/B | stage=AB | role=vb_app | expect=ok | A random string never refreshes or logs anything out
PASS K15/B | stage=AB | role=vb_app | expect=ok | Access tokens end at logout: the sid validates before and fails immediately after
PASS K16/B | stage=AB | role=vb_app | expect=ok | Inside the 10-second window nothing restores a logged-out session: neither the old nor the new token, nor the sid
PASS K17/B | stage=AB | role=vb_app | expect=ok | A sid only validates together with its own user (sub)
PASS K18/B | stage=AB | role=vb_migrator | expect=ok | Disabling an account ends its access tokens at once
PASS K19/B | stage=AB | role=vb_migrator | expect=ok | Theft detection (reuse after 10 s) ends access tokens of that session at once
PASS K20/B | stage=AB | role=vb_migrator | expect=ok | A completed password reset ends every access token
PASS K21/B | stage=AB | role=vb_app | expect=ok | Sign out everywhere ends the access tokens of every device
PASS K22/B | stage=AB | role=vb_app | expect=ok | A legitimate refresh keeps the same sid valid and returns the same session id
PASS K23/B | stage=AB | role=vb_migrator | expect=ok | The session cap ends the access tokens of the session it revokes
PASS K24/B | stage=AB | role=vb_migrator | expect=ok | Session revocation amendment: disable then re-enable never revives an old session or access token
PASS K26/B | stage=AB | role=vb_migrator | expect=ok | F10: a sign-in checked against the old password hash gets no session once the password changed
PASS K27/B | stage=AB | role=vb_app | expect=ok | Backend contract: a staff account's access token is valid only with a live staff session bound to that login; staff_token_bound checks the pairing
PASS K28/B | stage=AB | role=vb_migrator | expect=error (VBX_SESSION_IMMUTABLE) | Backend amendment: a revoked session cannot be revived, even by the owner role
    -> ERROR:  VBX_SESSION_IMMUTABLE: a session keeps its identity and a revocation is final
PASS K29/B | stage=AB | role=vb_migrator | expect=ok | Backend amendment: any password change ends every session at once (also outside complete_password_reset)
PASS K30/B | stage=AB | role=vb_app | expect=ok | Backend contract: session_for_refresh returns the session of a live refresh token, nothing after rotation or logout
PASS Q01/B | stage=AB | role=vb_app | expect=ok | A legitimate user who mistypes 3 times then signs in: allowed, and the counter is cleared
PASS Q02/B | stage=AB | role=vb_app | expect=error (VBX_LOCKED) | After 10 failures in 15 minutes sign-in is locked, even with the right password
    -> ERROR:  VBX_LOCKED: too many failed sign-ins; try again later
PASS Q03/B | stage=AB | role=vb_migrator | expect=ok | The lock expires after 15 minutes
PASS Q04/B | stage=AB | role=vb_app | expect=ok | Unknown emails behave exactly like known ones (no account enumeration)
PASS Q05/B | stage=AB | role=vb_migrator | expect=ok | Failures older than 15 minutes do not count
PASS Q06/B | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read or reset the throttle
    -> ERROR:  permission denied for table login_throttle
PASS Q07/B | stage=AB | role=vb_app | expect=ok | Email case and spaces do not split the counter
PASS Z01/B | stage=B | role=vb_app | expect=error (permission denied) | RT01: vb_app cannot insert a login token
    -> ERROR:  permission denied for table refresh_tokens
PASS Z02/B | stage=B | role=vb_app | expect=error (permission denied) | RT03: vb_app cannot insert a reset token
    -> ERROR:  permission denied for table refresh_tokens
PASS Z03/B | stage=B | role=vb_app | expect=error (permission denied) | RT05: vb_app cannot read token hashes
    -> ERROR:  permission denied for table refresh_tokens
PASS Z04/B | stage=B | role=vb_app | expect=error (permission denied) | RT04: vb_app cannot update tokens
    -> ERROR:  permission denied for table refresh_tokens
PASS Z05/B | stage=B | role=vb_app | expect=ok | After 0010 the whole legitimate session life cycle still works through functions
# auth stage B: total=65 pass=65 fail=0
PASS SF-neg verifier control: forged actor id, comment-only check, swallowing EXCEPTION handler, DECLARE side effect and unreviewed overload all reported; 5 changed pins (rolled back)
== Password-reset cutover (0011): only after the mail worker has delivered a canary
PASS M07 0011 refuses until the mail worker has delivered a reset mail
PASS M08 0011 applies after the canary; vb_app may now request and complete resets
PASS PV0011 privileges equal the reviewed allow-list baseline-0011.txt (340 lines)
PASS SF0011 staff functions derive the actor from an MFA-bound staff session; sources equal the reviewed pins (23): checked 22 functions executable by vb_app (22 SECURITY DEFINER), 5 staff functions
PASS PV-neg collector control: grant option, disabled trigger, foreign grantee, policy, changed body, role setting, parameter ACL, publication and schema grant all appear in the diff (rolled back)
PASS M09 re-running the executor is a no-op (history and checksums verified)
== Stage C: after 0011
# aud-01 stage C: total=0 pass=0 fail=0
PASS E01/C | stage=C | role=vb_app | expect=ok | RT03 fix: requesting a reset returns nothing to the API
PASS E09/C | stage=C | role=vb_app | expect=error (VBX_INVALID) | Only Argon2id PHC hashes are accepted (no plain passwords reach the database)
    -> E09.sql:4: ERROR:  VBX_INVALID: password hash must be an Argon2id PHC string
# auth stage C: total=2 pass=2 fail=0
== Concurrency (two real sessions each)
PASS L20 P1 race, refresh first: logout waits for the rotation, then also kills the token the refresh just issued
PASS L21 P1 race, logout first: the waiting refresh gets nothing
PASS L22 two tabs refresh the same token at once: one rotation, the other gets nothing, the session stays alive
PASS L23 two mail workers claim at the same time: disjoint mails (2 + 2), none sent twice
PASS L24 reclaimed mail: the expired worker's acknowledgement (sent while the reclaim held the row) and its failure report are refused; the new claim completes once
PASS L25 lost acknowledgement: re-offered once after the lease (2 attempts, at-least-once), newest claim completes, the late retry of the old ack is refused
PASS L26 expired but not reclaimed: the late acknowledgement is refused; the same mail and link are offered again and the new claim completes (2 attempts)
PASS L27 two simultaneous acknowledgements with one claim token: exactly one succeeds
PASS L29 expired, unreclaimed failure report refused (no error recorded, nothing released); the mail is claimable again
PASS L30 lease boundary: acknowledged at 4:50 counts, at 5:10 refused
PASS L31 provider ambiguity: reported inside the lease, re-offered at once with the same id and link (idempotency key stable), then completed
PASS L32 reclaim race at expiry: the late acknowledgement is refused, the concurrent reclaim wins once and completes
PASS L33 last attempt expired: refused ack, then dead-lettered with the link cleared (no stuck mail)
PASS L28 five stale failure reports cannot release, dead-letter or annotate a newer claim; the newer worker still completes
PASS L02 ten unstaggered rounds of two Super Admins demoting each other: no deadlock (fixed lock order)
PASS L01 two Super Admins demote each other at once: one commits, the other gets VBX_FORBIDDEN, one Super Admin remains
== Cost of the per-request access-token check (auth_session_active), informational
INFO PERF auth_session_active: 0.020 ms per call inside the database (2000 calls, local PostgreSQL 16; network round trip not included)
== Earlier evidence re-checked after 0010
PASS V01 PR #61 probes: S14 (vb_app changes users.role) now denied; the other 31 unchanged
PASS V02 RT01 (refresh-token review) now refused
PASS V02 RT02 (refresh-token review) now refused
PASS V02 RT03 (refresh-token review) now refused
PASS V02 RT04 (refresh-token review) now refused
== Rollback round trip (schema fingerprints; reverse drafts also remove their history row)
PASS RB00 0009 reverse refuses while a later migration is applied
PASS PV0010 privileges equal the reviewed allow-list baseline-0010.txt (336 lines)
PASS RB01a 0011 reversed: reset functions no longer executable by vb_app; equal to post-0010
PASS RB01 0010 reversed: schema and privileges equal the post-0009 state
PASS RB02 0009 reversed: equal to post-0008 (tokens kept: 15)
PASS RB03 0008 reversed: equal to the 0001-0007 baseline (accounts kept: 13)
PASS PV0007 privileges equal the reviewed allow-list baseline-0007.txt (198 lines)
PASS RB03b history is back to 0007, so the executor sees a clean prefix
PASS RB04 the executor re-applies 0008-0011 (staff re-enrolled, canary re-sent) and reproduces the same schema
```

## run-tests-0012a.sh (inert draft, local only)

```
== 0001-0011 as in run-tests.sh (fixtures, staff second factors, mail canary)
PASS PV0011 privileges equal the reviewed allow-list baseline-0011.txt (340 lines)
PASS SF0011 no verifier violation; sources equal the reviewed pins (23)
== 0012a (inert draft): precheck, apply, backfill
PASS O-B00a the default candidate list still holds 0008-0011 only (0012a is not a candidate)
PASS O-B00b the separate draft list pins 0012a and the repository SQL policy (v4) accepts it
PASS O-B01 precheck refuses while one stored hash does not parse (salt shorter than 8 bytes); nothing recorded
PASS O-B02 the repository executor applies 0012a over existing accounts
PASS PV0012a privileges equal the reviewed allow-list baseline-0012a.txt (363 lines)
PASS SF0012a no verifier violation; sources equal the reviewed pins (27)
PASS O-B03 backfill: every account (13/13) has a credential row whose parameters and salt rebuild its PHC prefix
== Sign-in with the digest (API side computed in Bun, as the API would)
PASS O-B04 an existing account signs in with its OLD password after the backfill (real Bun.password hash, no reset)
PASS O-B05 email normalised as everywhere else (case, spaces)
PASS O-B06 wrong password: no row, one failure counted in the database
PASS O-B07 missing or 1-byte digest: no row
PASS O-B08 unknown email: same parameters and a salt of the same length as a real account, stable per email, different per email (no enumeration by shape)
PASS O-B09 unknown email: no row and one counted failure, exactly as a wrong password
PASS O-B10 after 10 failures the right password is refused with VBX_LOCKED, and an unknown email locks the same way
PASS O-B11 disabled account with the right password: VBX_FORBIDDEN (as issue_verified_login today)
== Legacy writers keep the verifier in sync (sign-up, password reset)
PASS O-B12 sign-up by today's direct INSERT: the trigger stores the verifier; the new account signs in with the digest
PASS O-B13 password reset (0011 path, PHC string): the old password stops working, the new one signs in
PASS O-B14 a PHC string that cannot be parsed is refused at write time (it could never sign in)
== Privileges (negative)
PASS O-B15 vb_app cannot read or write user_credentials or credential_secrets, nor call the helpers; vb_mailer cannot read them
PASS O-B16 PUBLIC still has EXECUTE on no voxbazaar function
== SH1: session-bound seller self-service
PASS O-B17 become_seller(user, sid, shop): a sid that is not a live session of that user is refused; the live one works
PASS O-B18 submit_verification(user, sid, ...): another user's live session is refused; the user's own session works
== RT01 is still OPEN after 0012a (closed only by 0012b)
INFO R10 still reproducible after 0012a (by design): vb_app reads the hash and mints a seller session. 0012b must revoke it.
== Rollback (reverse draft) and re-apply
PASS O-B20 0012a reversed: schema fingerprint equals the post-0011 state
PASS PV0011 privileges equal the reviewed allow-list baseline-0011.txt (340 lines)
PASS SF0011 no verifier violation; sources equal the reviewed pins (23)
PASS O-B21 history back to 0011; accounts kept: 14
PASS O-B22 after the reverse, today's sign-in path still works for an account whose password changed while 0012a was live
PASS O-B23 the executor re-applies 0012a and reproduces the same schema; the new account signs in again: usr_ob12
PASS O-B24 re-running the executor is a no-op
```

