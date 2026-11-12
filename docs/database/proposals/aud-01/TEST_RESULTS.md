# AUD-01 proposal test results

Run: 2026-11-12 on a new local PostgreSQL 16.15 cluster (`run-tests.sh`), draft SHA-256 `4ce0ea8c8d960c52ef128c53564e6709891745d68e45e5725be4a4df9a70a470`. No hosted database was contacted.

```
== Before 0008 (today's privileges)
INFO H01 today vb_app can make a buyer Super Admin with one UPDATE
INFO H02 today vb_app can point seller A at seller B's shop (requireSeller would then open shop B to seller A)
PASS M01 draft refuses to apply while a user points at a shop they do not own (nothing applied)
PASS M02 failed apply left no objects behind
PASS M03 draft applies in one transaction over existing valid accounts
== After 0008
PASS A01 | role=vb_app | expect=ok | Super Admin creates a staff account (POST /api/admin/staff, new email)
    -> committed/rolled back without error
PASS A02 | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot create staff
    -> ERROR:  VBX_FORBIDDEN: actor aud_support may not perform this change
PASS A03 | role=vb_app | expect=error (VBX_FORBIDDEN) | Moderator cannot create staff
    -> ERROR:  VBX_FORBIDDEN: actor aud_moderator may not perform this change
PASS A04 | role=vb_app | expect=error (VBX_FORBIDDEN) | A disabled Super Admin cannot act
    -> ERROR:  VBX_FORBIDDEN: actor aud_super_off may not perform this change
PASS A05 | role=vb_app | expect=error (VBX_FORBIDDEN) | An unknown actor id cannot act
    -> ERROR:  VBX_FORBIDDEN: actor usr_does_not_exist may not perform this change
PASS A06 | role=vb_app | expect=error (VBX_INVALID) | Unknown staff role is rejected
    -> ERROR:  VBX_INVALID: staff role owner
PASS A07 | role=vb_app | expect=ok | Super Admin promotes an existing buyer (POST /api/admin/staff, existing email)
    -> committed/rolled back without error
PASS A08 | role=vb_app | expect=ok | Promoting a disabled account with activate=true re-activates it (today's API behaviour; see README question 2)
    -> committed/rolled back without error
PASS A09 | role=vb_app | expect=ok | Super Admin removes staff access (PATCH staffRole null): admin -> buyer
    -> committed/rolled back without error
PASS A10 | role=vb_app | expect=ok | Removing staff access from a non-staff account changes nothing
    -> committed/rolled back without error
PASS A11 | role=vb_app | expect=error (VBX_IS_SELLER) | A seller account cannot become staff
    -> ERROR:  VBX_IS_SELLER: seller accounts cannot be staff
PASS A12 | role=vb_app | expect=error (VBX_SELF_CHANGE) | Nobody changes their own role
    -> ERROR:  VBX_SELF_CHANGE: you cannot change your own account
PASS A13 | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot change staff roles
    -> ERROR:  VBX_FORBIDDEN: actor aud_support may not perform this change
PASS A14 | role=vb_app | expect=ok | One Super Admin may demote another while one stays active
    -> committed/rolled back without error
PASS A15 | role=vb_app | expect=ok | Support disables a buyer; every session of that buyer is revoked
    -> committed/rolled back without error
PASS A16 | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot disable a staff account
    -> ERROR:  VBX_FORBIDDEN: only a Super Admin can change a staff account
PASS A17 | role=vb_app | expect=ok | Super Admin disables a staff account
    -> committed/rolled back without error
PASS A18 | role=vb_app | expect=error (VBX_FORBIDDEN) | Moderator has no users:manage permission
    -> ERROR:  VBX_FORBIDDEN: actor aud_moderator may not perform this change
PASS A19 | role=vb_app | expect=error (VBX_SELF_CHANGE) | Nobody changes their own status
    -> ERROR:  VBX_SELF_CHANGE: you cannot change your own account
PASS A20 | role=vb_app | expect=error (VBX_INVALID) | Unknown status is rejected
    -> ERROR:  VBX_INVALID: status banned
PASS B01 | role=vb_app | expect=error (VBX_FORBIDDEN) | First-Super-Admin bootstrap is inert once a Super Admin exists
    -> ERROR:  VBX_FORBIDDEN: a Super Admin already exists
PASS B02 | role=vb_migrator | expect=ok | Bootstrap works on a system with no Super Admin (simulated by the owner inside a rolled-back transaction)
    -> committed/rolled back without error
PASS F01 | role=vb_app | expect=ok | Seller apply as a new visitor: register, create shop, become seller (same statements as seller.ts)
    -> committed/rolled back without error
PASS F02 | role=vb_app | expect=ok | Seller apply as a signed-in buyer
    -> committed/rolled back without error
PASS F03 | role=vb_app | expect=error (VBX_FORBIDDEN) | Cannot become seller of someone else's shop
    -> ERROR:  VBX_FORBIDDEN: shop aud_shop_a is not owned by user aud_applicant
PASS F04 | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | A seller cannot take a second shop
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS F05 | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | Staff cannot become sellers
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS F06 | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | A disabled account cannot become a seller
    -> ERROR:  VBX_NOT_ELIGIBLE: only an active buyer without a shop can become a seller
PASS O01 | role=vb_migrator | expect=error (users_shop_owned_fk) | Even the owner cannot point a user at a shop they do not own
    -> ERROR:  insert or update on table "users" violates foreign key constraint "users_shop_owned_fk"
PASS O02 | role=vb_migrator | expect=error (users_staff_role_matches_role) | Admin without staff role is impossible
    -> ERROR:  new row for relation "users" violates check constraint "users_staff_role_matches_role"
PASS O03 | role=vb_migrator | expect=error (users_seller_has_shop) | Seller without a shop is impossible
    -> ERROR:  new row for relation "users" violates check constraint "users_seller_has_shop"
PASS P01 | role=vb_app | expect=error (permission denied) | Direct role change is denied
    -> ERROR:  permission denied for table users
PASS P02 | role=vb_app | expect=error (permission denied) | Direct staff_role change is denied
    -> ERROR:  permission denied for table users
PASS P03 | role=vb_app | expect=error (permission denied) | Direct shop_id change is denied (would grant another seller's shop)
    -> ERROR:  permission denied for table users
PASS P04 | role=vb_app | expect=error (permission denied) | Direct password change is denied
    -> ERROR:  permission denied for table users
PASS P05 | role=vb_app | expect=error (permission denied) | Direct status change is denied
    -> ERROR:  permission denied for table users
PASS P06 | role=vb_app | expect=error (permission denied) | INSERT with role admin is denied
    -> ERROR:  permission denied for table users
PASS P07 | role=vb_app | expect=error (permission denied) | INSERT with staff_role is denied
    -> ERROR:  permission denied for table users
PASS P08 | role=vb_app | expect=error (permission denied) | INSERT with shop_id is denied
    -> ERROR:  permission denied for table users
PASS P09 | role=vb_app | expect=ok | Registration still works and always creates an active buyer
    -> committed/rolled back without error
PASS P10 | role=vb_app | expect=ok | Profile name changes still work
    -> committed/rolled back without error
PASS P11 | role=vb_app | expect=error (users_password_hash_format) | A plaintext or non-argon2id password is rejected
    -> ERROR:  new row for relation "users" violates check constraint "users_password_hash_format"
PASS P12 | role=vb_app | expect=error (permission denied) | Internal helpers are not callable by vb_app
    -> ERROR:  permission denied for function require_staff_actor
PASS P13 | role=vb_app | expect=error (permission denied) | vb_app cannot change who owns a shop
    -> ERROR:  permission denied for table shops
PASS R01 | role=vb_app | expect=ok | Valid reset link changes the password once and revokes every session
    -> committed/rolled back without error
PASS R02 | role=vb_app | expect=error (VBX_INVALID_TOKEN) | A used reset link cannot be used again
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R03 | role=vb_app | expect=error (VBX_INVALID_TOKEN) | An expired reset link is rejected
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R04 | role=vb_app | expect=error (VBX_INVALID_TOKEN) | A login (refresh) token is not a reset link
    -> ERROR:  VBX_INVALID_TOKEN: reset link is invalid or expired
PASS R05 | role=vb_app | expect=error (VBX_INVALID) | Only argon2id hashes are accepted
    -> ERROR:  VBX_INVALID: password hash must be argon2id
# cases total=49 pass=49 fail=0
== L01 two Super Admins demote each other at the same moment
    super_1 demotes super_2: COMMITTED | super_2 demotes super_1: VBX_LAST_SUPER_ADMIN | active Super Admins left: 1
PASS L01 exactly one demotion committed, no deadlock, one Super Admin remains
== PR #61 validation suite after 0008 (S14 documented the hole and must now be denied)
    other probes passing: 31 of 31
    FAIL S14 | role=vb_app | expect=ok | RISK (documented): vb_app can change users.role; API must guard it
        -> ERROR:  permission denied for table users
PASS V01 S14 is now denied
PASS V02 the other 31 probes still pass
```
