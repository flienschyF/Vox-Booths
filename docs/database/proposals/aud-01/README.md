# AUD-01 remediation proposal: user privileges

Status: **proposal for review**. Nothing here is applied to any shared database, nothing is added to `migrations/` or `manifest.json`, and no API code is changed. All tests ran on throwaway local clusters.

Finding (from `docs/database/audit/AUDIT_AND_GAP_REPORT.md`, AUD-01, High): the runtime role `vb_app` can write `users.role`, `users.staff_role`, `users.shop_id`, `users.password_hash` and `users.status` directly, and can INSERT a user with any role. One API bug that passes request fields into a user write becomes privilege escalation, a cross-tenant shop takeover, an account takeover or a lockout, and the database records nothing.

## 1. What we found in detail

| # | Today | Impact | Shown by |
| --- | --- | --- | --- |
| 1 | `vb_app` may `UPDATE users SET role = 'admin', staff_role = 'super_admin'` | Any user becomes Super Admin | H01 (`run-tests.sh`) |
| 2 | `vb_app` may set `users.shop_id` to any shop; `requireSeller` (`src/lib/auth.ts`) trusts `users.shop_id` without checking `shops.owner_id` | Seller A gets full access to seller B's shop (brief rule 8) | H02 |
| 3 | `vb_app` may INSERT a user with `role`, `staff_role` or `shop_id` | A new account can be created as staff or attached to a shop | P06–P08 |
| 4 | `vb_app` may UPDATE `password_hash` for any user; the reset token is checked only in API code | Account takeover with no valid reset link | P04, R01–R05 |
| 5 | `vb_app` may UPDATE `status` | Lock out staff, or re-enable a disabled account | P05 |
| 6 | No rule ties `role` to `staff_role` / `shop_id`, and nothing checks the hash format | Inconsistent accounts (admin without staff role, seller without shop, plaintext password) | O02, O03, P11 |
| 7 | "Keep one active Super Admin" is checked in the API without a lock | Two Super Admins demoting each other at once can leave none | L01 |

## 2. Proposed change

Draft SQL: [`0008_user_privilege_hardening.sql.draft.txt`](0008_user_privilege_hardening.sql.draft.txt) (SHA-256 `4ce0ea8c8d960c52ef128c53564e6709891745d68e45e5725be4a4df9a70a470`).

**Rules for every writer, including the owner**
- `users_staff_role_matches_role`: `role = 'admin'` exactly when `staff_role` is set.
- `users_seller_has_shop`: `role = 'seller'` exactly when `shop_id` is set.
- `users_shop_owned_fk`: `(shop_id, id)` must match `shops (id, owner_id)`, so a user can only be linked to the shop they own (needs `UNIQUE (id, owner_id)` on `shops`; deferrable, like the existing `users_shop_fk`).
- `users_password_hash_format`: only argon2id hashes (what `Bun.password.hash` produces).

**Runtime privileges (`vb_app`)**
- INSERT only `(id, email, password_hash, full_name, created_at)`: a new account is always an active buyer.
- UPDATE only `full_name`. `role`, `staff_role`, `shop_id`, `password_hash`, `status` are revoked.
- SELECT unchanged (login needs `password_hash`).

**One function per legitimate change** (`SECURITY DEFINER`, owner `vb_owner`, fixed `search_path`, EXECUTE for `vb_app` only, each writes `audit_log`):

| Function | Replaces | Rules enforced in the database |
| --- | --- | --- |
| `become_seller(user_id, shop_id)` | `seller.ts:48` UPDATE role/shop_id | active buyer, no shop yet, not staff, shop owned by that user |
| `create_staff_user(actor_id, id, email, hash, name, staff_role)` | `admin.ts:187` INSERT staff | actor is an active Super Admin; valid staff role |
| `set_staff_role(actor_id, target_id, staff_role, activate)` | `admin.ts:163-166, 186` | actor is an active Super Admin; not self; target not a seller; NULL removes staff access; never removes the last active Super Admin (locked) |
| `set_user_status(actor_id, target_id, status)` | `admin.ts:159-160` | actor is an active Super Admin or Support; only a Super Admin changes a staff account; not self; last Super Admin kept; disabling revokes all sessions in the same transaction |
| `reset_password(token_hash, hash)` | `auth.ts:90-93` | consumes one unused, unexpired `pr_` reset token, sets an argon2id hash, revokes all sessions |
| `bootstrap_super_admin(id, email, hash, name)` | seed / first deployment | only while no Super Admin row exists at all; inert afterwards |

The permission rules mirror `PERMISSIONS` in `packages/shared` (`staff:manage` = Super Admin; `users:manage` = Super Admin, Support). If that map changes, these functions must change with it.

**What the database still cannot do.** It cannot see the HTTP session, so it trusts the `actor_id` the API passes. It does verify that this actor exists, is active and holds the right staff role, and records the actor in `audit_log`. A bug can therefore no longer escalate without the id of a real Super Admin, and every change is attributable.

## 3. Test evidence (local only)

`run-tests.sh` on a new empty PostgreSQL 16 cluster, built with the PR #61 tools (same schema as Supabase Development), with accounts written using today's privileges before the draft is applied. Full output: [`TEST_RESULTS.md`](TEST_RESULTS.md).

| Group | Cases | Result |
| --- | --- | --- |
| Hole reproduced before the change | H01, H02 | reproduced |
| Draft refuses existing bad data and applies atomically over valid data | M01–M03 | 3/3 pass |
| Direct writes denied, registration and profile edits still work | P01–P13 | 13/13 pass |
| Rules hold even for the owner | O01–O03 | 3/3 pass |
| Seller onboarding (new visitor, signed-in buyer) and its refusals | F01–F06 | 6/6 pass |
| Staff and account administration, allowed and refused | A01–A20 | 20/20 pass |
| Password reset | R01–R05 | 5/5 pass |
| First Super Admin bootstrap | B01–B02 | 2/2 pass |
| Two Super Admins demote each other concurrently | L01 | one commits, the other gets `VBX_LAST_SUPER_ADMIN`, no deadlock |
| PR #61 validation suite after the change | V01–V02 | S14 (which documented this hole) is now denied; the other 31 probes pass |

## 4. API and seed changes needed (not made here)

| Route / file | Today | With 0008 |
| --- | --- | --- |
| `auth.ts` register | INSERT id, email, hash, name | unchanged |
| `auth.ts` password-reset/confirm | `rotateRefresh(token,'pr')` then UPDATE password, revoke tokens | `select voxbazaar.reset_password(${sha256(token)}, ${hash})`; map `VBX_INVALID_TOKEN` to 400 `INVALID_TOKEN` |
| `seller.ts` apply | INSERT user, shop, verification, payout; UPDATE role/shop_id | same inserts, then `select * from voxbazaar.become_seller(${userId}, ${shopId})` in the same transaction |
| `admin.ts` PATCH users/:id | UPDATE status; UPDATE role/staff_role | `set_user_status(${me.id}, …)`, `set_staff_role(${me.id}, …)`; keep the API's own checks for friendly messages |
| `admin.ts` POST staff | UPDATE existing / INSERT new | `set_staff_role(${me.id}, existing.id, role, true)` / `create_staff_user(${me.id}, …)` |
| `db/seed.ts` | INSERT accounts with role/staff/shop | buyers and future sellers as plain INSERT; shops; `become_seller` per seller; `bootstrap_super_admin`; `create_staff_user` for Moderator and Support |

Error mapping: `VBX_FORBIDDEN` → 403 `FORBIDDEN`; `VBX_SELF_CHANGE`, `VBX_LAST_SUPER_ADMIN`, `VBX_IS_SELLER`, `VBX_NOT_ELIGIBLE` → 409 with the existing codes; `VBX_INVALID` → 422; `VBX_NOT_FOUND` → 404. The API's existing pre-checks stay, so normal responses do not change; the database becomes the backstop.

## 5. Rollout without downtime (proposed)

1. **0008a, additive:** the four constraints and the six functions. The old API keeps working (it still has its grants). Validate existing data first: the migration refuses (M01) if any user points at a shop they do not own.
2. **API PR:** switch the routes and seed to the functions; tests for each route and for the error mapping.
3. **0008b, revoke:** remove the direct INSERT/UPDATE privileges and flip S14 in the PR #61 suite to `expect=error`.

Each step goes through the normal process (local tests, PR, digest approved on GitHub, `apply-hosted`). Rollback: 0008b can be reversed by re-granting the columns; 0008a only adds objects.

## 6. Questions for the owner

1. Approve the three-step rollout (0008a → API → 0008b) instead of one combined change?
2. `POST /api/admin/staff` with the email of a **disabled** account re-activates it today. Keep that (`activate = true`), or require a separate status change?
3. Should Support keep the right to disable **seller** accounts (today: yes)?
4. `bootstrap_super_admin` is granted to `vb_app` so the local seed can run as `vb_app`; it is inert once any Super Admin exists. Alternatively grant it only to `vb_migrator` and create the first Super Admin as an operator step.
5. Out of scope here but related: `vb_app` can INSERT `refresh_tokens` for any user, so a bug could mint a session or a reset token. Review separately?
