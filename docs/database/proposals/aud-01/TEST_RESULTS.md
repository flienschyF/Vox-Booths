# AUD-01 proposal (revision 2.1): test results

Run: 2026-11-12 with `run-tests.sh` on a new local PostgreSQL 16 cluster (pgcrypto in schema `extensions`, as on Supabase). Drafts: 0008a `39b0b9b62fa035987734c2ccef973dd9f498aca79cd951d27b2c768648b4b94e`, 0008b `9007bc5101453b8958835330c8ae1019d016c32995bb03d6f6f4a2edfcfd5589`. No hosted database was contacted. Each case line shows `id/stage`; error cases show the database's message.

```
== Before 0008 (today's privileges)
INFO H01 today vb_app can make a buyer Super Admin with one UPDATE
INFO H02 today vb_app can point seller A at seller B's shop (requireSeller would then open shop B to seller A)
== Stage 1: 0008a (additive)
PASS M00 0008a refuses without pgcrypto in schema extensions
PASS T00 test TOTP helper matches the RFC 6238 SHA-1 vectors
PASS M01 0008a refuses to apply while a user points at a shop they do not own
PASS M02 the refused apply left nothing behind
PASS M03 0008a applies in one transaction over existing valid accounts
PASS T01 draft totp_at and base32 match RFC 6238 (step 1 = 287082) and RFC 4648
PASS M04 0008b refuses while no Super Admin has a confirmed second factor
== Transition: existing staff enroll a second factor (operator link -> staff confirms with their authenticator)
    aud_super_1 enrolled (confirmed with an independently computed code)
    aud_super_2 enrolled (confirmed with an independently computed code)
    aud_support enrolled (confirmed with an independently computed code)
    aud_moderator enrolled (confirmed with an independently computed code)
PASS T02 SQL test helper and Python hmac compute the same code
== Stage 1 cases (today's API and the new functions side by side)
PASS B01/A | stage=AB | role=vb_migrator | expect=error (VBX_FORBIDDEN) | Operator bootstrap is refused once a Super Admin exists
    -> ERROR:  VBX_FORBIDDEN: a Super Admin already exists
PASS B02/A | stage=AB | role=vb_migrator | expect=ok | Operator bootstrap works on a system with no Super Admin and returns an enrollment link (simulated, rolled back)
PASS C01/A | stage=A | role=vb_app | expect=ok | Legacy register INSERT still works after 0008a
PASS C02/A | stage=A | role=vb_app | expect=ok | Legacy seller apply (INSERT shop, UPDATE role + shop_id) still works after 0008a
PASS C03/A | stage=A | role=vb_app | expect=ok | Legacy staff INSERT (role admin + staff_role) still works after 0008a
PASS C04/A | stage=A | role=vb_app | expect=ok | Legacy status UPDATE still works after 0008a
PASS C05/A | stage=A | role=vb_app | expect=ok | Legacy password UPDATE still works after 0008a
PASS C06/A | stage=A | role=vb_app | expect=ok | Legacy staff role UPDATE still works after 0008a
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
PASS R01/A | stage=AB | role=vb_app | expect=ok | Valid reset link changes the password once and revokes every session
PASS R02/A | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | A used reset link cannot be used again
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R03/A | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | An expired reset link is rejected
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R04/A | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | A login token is not a reset link
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R05/A | stage=AB | role=vb_app | expect=error (VBX_INVALID) | Only argon2id hashes are accepted
    -> ERROR:  VBX_INVALID: password hash must be argon2id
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
# stage A cases total=60 pass=60 fail=0
== Stage 3: 0008b (revoke direct writes)
PASS M05 0008b applies once every active staff member has a confirmed second factor
== Stage 3 cases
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
PASS R01/B | stage=AB | role=vb_app | expect=ok | Valid reset link changes the password once and revokes every session
PASS R02/B | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | A used reset link cannot be used again
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R03/B | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | An expired reset link is rejected
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R04/B | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | A login token is not a reset link
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R05/B | stage=AB | role=vb_app | expect=error (VBX_INVALID) | Only argon2id hashes are accepted
    -> ERROR:  VBX_INVALID: password hash must be argon2id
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
# stage B cases total=64 pass=64 fail=0
== L01 two Super Admins demote each other at the same moment (each with a real staff session)
    super_1 demotes super_2: COMMITTED | super_2 demotes super_1: VBX_LAST_SUPER_ADMIN | active Super Admins left: 1
PASS L01 exactly one demotion committed, no deadlock, one Super Admin remains
== PR #61 validation probes after 0008b
PASS V01 S14 (vb_app changes users.role) is now denied: permission denied for table users
PASS V02 the other 31 PR #61 probes still pass
```
