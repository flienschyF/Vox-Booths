# AUD-01 remediation proposal: user privileges (revision 2.1)

Status: **proposal for review**. Nothing here is applied to any shared database. Nothing is added to `migrations/` or `manifest.json`, and no API code is changed. No hosted migration is approved. All tests ran on throwaway local clusters.

**Owner decisions (2026-11-12), now reflected in the drafts:**

| Decision | Applied |
| --- | --- |
| TOTP approved as the staff second factor; secure enrollment, recovery and session handling | one-time enrollment links (72 h), secret shown once, single-use codes, lockout; recovery by a Super Admin (`reset_staff_mfa`) or, if none can help, by the operator with a reason (`operator_issue_staff_enrollment`, W15–W16); sessions re-checked on every call |
| Staff sessions: 8 h maximum, 30 min idle | unchanged in the draft |
| Support may disable or re-enable sellers; reason required and audited | W05, W06, W08 |
| Refresh-token high-severity findings first | remediation drafts 0009a/0009b: [`../refresh-tokens/`](../refresh-tokens/README.md) |

Revision 2 answered the owner review of PR #62:

| Review point | Where |
| --- | --- |
| 1. A user id must never be enough to authorize a privileged operation | §2 trusted-actor boundary; tests X01–X21 |
| 2. Super Admin bootstrap only through a controlled operator process | `bootstrap_super_admin` has no grant to `vb_app`; [OPERATOR_PROCEDURE.md](OPERATOR_PROCEDURE.md); tests X17, B01–B02 |
| 3. Genuine additive / API transition / revocation stages | `0008a` (additive), §5 API transition, `0008b` (revocation); tests C01–C06, M00–M05 |
| 4. Regression cases for forged actor identity and legitimate admin workflows | X01–X21 and W01–W14, run in both stages |
| 5. Separate high-priority review of `refresh_tokens` INSERT | [`../refresh-tokens/REVIEW.md`](../refresh-tokens/REVIEW.md) |
| Policy: no automatic reactivation of disabled staff | `set_staff_role` never changes status; W03, W14 |
| Policy: Support may disable sellers, with a required reason and audit | `set_user_status` requires a reason and logs it; W05–W08 |

## 1. The finding

AUD-01 (High, see `docs/database/audit/AUDIT_AND_GAP_REPORT.md`): the runtime role `vb_app` can write `users.role`, `staff_role`, `shop_id`, `password_hash` and `status` directly, and can INSERT a user with any role. `run-tests.sh` reproduces it first:

- **H01:** one UPDATE makes a buyer Super Admin.
- **H02:** one UPDATE points seller A at seller B's shop. `requireSeller` trusts `users.shop_id`, so seller A gets full access to shop B.

## 2. Trusted-actor boundary

**Revision 1 problem.** The functions took an `actor_id` and checked that this user was an active Super Admin. A bug, or SQL running as `vb_app`, could pass any Super Admin's id.

**Revision 2: no privileged function accepts an actor id.** The actor is derived inside the database from a **staff session token**, and that token can only be obtained with the staff member's **second factor**.

1. **Password.** The staff member signs in with their password as today. The API verifies it.
2. **Second factor.** The API calls `open_staff_session(user_id, code)` with the 6-digit TOTP code from the staff member's authenticator app.
   - The database checks the code against the staff member's secret in `staff_mfa`. `vb_app` has no privilege on that table.
   - A code is accepted only once (`last_step`).
   - Five wrong codes lock the second factor for 15 minutes.
   - If the code is right, the database creates a random session token and returns it once. It stores only its SHA-256 in `staff_sessions` (no `vb_app` privilege). The session lasts at most 8 hours and ends after 30 minutes idle.
3. **Privileged calls.** Every privileged function takes that token as its first argument. `staff_actor()` hashes it, finds the session, and then re-checks on every call that:
   - the account is still active staff;
   - its second factor is still confirmed;
   - its staff role is allowed for this function.

   It then refreshes the idle timer. Demotion, disabling, a second-factor reset and logout therefore take effect immediately (X10–X12, X21).

**What this does not cover.** A full compromise of the API server process could intercept a staff member's code or token while they use it. That is out of scope for a database control and needs host security, short sessions and audit review.

### Threats

| Threat | Today | After 0008a + 0008b |
| --- | --- | --- |
| API bug passes another user's id (IDOR, mass assignment) | escalates | refused: ids are not credentials (X02–X04) |
| SQL injection or any code running as `vb_app` | can rewrite roles, shops, passwords | cannot write those columns (P01–P08); cannot read secrets or session hashes (X14–X15); cannot open a staff session without the staff member's current code (X03–X05, X13) |
| Stolen staff password | full staff access | no staff power without the second factor |
| Two Super Admins removing each other at once | can leave none | exactly one succeeds (L01) |
| Compromised API host | everything | out of scope (see above) |

## 3. What is proposed

### Stage 1: [`0008a_staff_identity_additive.sql.draft.txt`](0008a_staff_identity_additive.sql.draft.txt) (additive)

SHA-256 `39b0b9b62fa035987734c2ccef973dd9f498aca79cd951d27b2c768648b4b94e`.

**Prerequisite check.** pgcrypto must be in schema `extensions` (as on Supabase), and `vb_owner` must be able to use it. Otherwise 0008a refuses to apply (M00).

**Account shape rules** (they hold for every writer; today's API already satisfies them, C01–C06):
- `users_staff_role_matches_role`
- `users_seller_has_shop`
- `users_password_hash_format` (argon2id only)
- `users_shop_owned_fk`: `(shop_id, id)` must match `shops (id, owner_id)`. 0008a refuses to apply while any user points at a shop they do not own (M01).

**New tables.** `staff_mfa` and `staff_sessions`. `vb_app` has no privilege on either.

**Functions available to `vb_app`.** All are `SECURITY DEFINER`, owned by `vb_owner`, with a fixed `search_path`, and each writes `audit_log`:

| Function | Who | Rules |
| --- | --- | --- |
| `staff_mfa_begin(enrollment_token)` | new or reset staff member | one-time link, 72 h; shows the secret once (X20); account must be active staff (W14) |
| `staff_mfa_confirm(enrollment_token, code)` | same | confirms the authenticator |
| `open_staff_session(user_id, code)` / `close_staff_session(token)` | staff | see §2 |
| `create_staff_user(session, …, staff_role)` | Super Admin | returns the new staff member's enrollment link |
| `set_staff_role(session, target, role or NULL, reason)` | Super Admin | reason required; not self; sellers cannot be staff; last Super Admin kept (locked); **never changes status**; removing staff deletes the second factor and ends sessions; promotion issues an enrollment link |
| `set_user_status(session, target, status, reason)` | Super Admin; Support for buyer and seller accounts only | reason required (5–500 characters) and written to `audit_log`; disabling ends all login and staff sessions |
| `reset_staff_mfa(session, target, reason)` | Super Admin | lost device: ends the target's sessions, issues a new link |
| `become_seller(user_id, shop_id)` | seller onboarding | active buyer, no shop yet, shop owned by that user |
| `reset_password(token_hash, hash)` | password reset | consumes one valid `pr_` token; argon2id only; ends all sessions |

**Operator-only functions.** These have no grant at all: only an operator who logs in as `vb_migrator` and runs `SET ROLE vb_owner` can call them, and they also check `session_user`.
- `bootstrap_super_admin`
- `operator_issue_staff_enrollment(user_id, reason)`: gives existing staff their first enrollment link during the transition, and is the **recovery** path when a staff member who already has a second factor lost it and no Super Admin can help (for example the last Super Admin). Recovery requires a reason and ends that person's sessions (W15–W16).

Procedure: [OPERATOR_PROCEDURE.md](OPERATOR_PROCEDURE.md).

### Stage 2: API transition (not part of this PR)

Stage 2 is the API release described in §5. The old and new paths work side by side after 0008a, so this release can roll out and roll back freely. During the transition every staff member enrolls a second factor.

### Stage 3: [`0008b_revoke_direct_user_writes.sql.draft.txt`](0008b_revoke_direct_user_writes.sql.draft.txt) (revocation)

SHA-256 `9007bc5101453b8958835330c8ae1019d016c32995bb03d6f6f4a2edfcfd5589`.

It refuses to apply unless:
- 0008a is present;
- at least one active Super Admin has a confirmed second factor;
- every active staff member has a confirmed second factor (M04).

Then:
- `vb_app` may INSERT only `(id, email, password_hash, full_name, created_at)`, so a new account is always a plain buyer.
- `vb_app` may UPDATE only `full_name`.

Reverse: re-grant the columns.

## 4. Test evidence (local only)

`run-tests.sh` runs on a new empty PostgreSQL 16 cluster built with the PR #61 tools (the same schema as Supabase Development). It writes accounts with today's privileges before anything is applied. Full output: [TEST_RESULTS.md](TEST_RESULTS.md).

| Group | Cases | Stage 1 (0008a) | Stage 3 (0008b) |
| --- | --- | --- | --- |
| Hole reproduced before the change | H01–H02 | reproduced | — |
| Apply guards: no pgcrypto, bad data, nothing left behind, applies; 0008b refuses without enrolled staff | M00–M05 | 6/6 | — |
| TOTP correctness: RFC 6238 vectors, RFC 4648 base32, independent Python check | T00–T02 | 3/3 | — |
| Today's API statements still work after 0008a | C01–C06 | 6/6 | — |
| Shape rules hold even for the owner | O01–O04 | 4/4 | 4/4 |
| **Forged actor identity** | X01–X21 | 21/21 | 21/21 |
| **Legitimate admin workflows**, including operator recovery | W01–W16 | 16/16 | 16/16 |
| Seller onboarding and its refusals | F01–F06 | 6/6 | 6/6 |
| Password reset | R01–R05 | 5/5 | 5/5 |
| Operator bootstrap | B01–B02 | 2/2 | 2/2 |
| Direct writes denied; registration and name edits still work | P01–P10 | — | 10/10 |
| Two Super Admins demote each other concurrently, each with a real session | L01 | — | one commits, the other gets `VBX_LAST_SUPER_ADMIN`, no deadlock |
| PR #61 validation probes after 0008b | V01–V02 | — | S14 now denied; the other 31 pass |

**How the tests get codes.** `tests/totp_helper.sql` plays the authenticator app for the tests: it holds the secrets that enrollment returned and computes codes with its own base32 decoder. It is test scaffolding, not part of either migration. It is checked against the RFC vectors (T00) and against Python's `hmac` (T02), and the existing staff in the test are enrolled with codes computed by Python.

## 5. API changes needed in stage 2 (not made here)

| Route / file | Today | With 0008a |
| --- | --- | --- |
| `auth.ts` login (staff) | password → session | password → API asks for the 6-digit code → `open_staff_session(user.id, code)` → token in an httpOnly cookie `vb_staff` (path `/api/admin`) or the mobile body; no row returned → 401 |
| `auth.ts` logout | revoke refresh token | also `close_staff_session` |
| `auth.ts` password-reset/confirm | `rotateRefresh('pr')`, then UPDATE password | `reset_password(sha256(token), hash)` with AUD-01 alone; replaced by `complete_password_reset` from the refresh-tokens remediation |
| `seller.ts` apply | UPDATE role/shop_id | `become_seller(userId, shopId)` in the same transaction |
| `admin.ts` PATCH users/:id | UPDATE status / role | `set_user_status(staffToken, id, status, reason)` and `set_staff_role(staffToken, id, role, reason)`; the request must include `reason` |
| `admin.ts` POST staff | UPDATE existing (re-activates) / INSERT new | `set_staff_role(...)` for an existing email (no re-activation) / `create_staff_user(...)`; email the enrollment link |
| new | — | `POST /api/admin/mfa/begin`, `/confirm` (enrollment page), `POST /api/admin/staff/:id/mfa-reset` |
| `requirePermission` | role from the user row | unchanged for reads; every privileged write passes the staff token so the database decides |
| `db/seed.ts` | INSERT staff with roles | buyers and sellers as now via plain INSERT + `become_seller`; staff via the operator procedure (local seed may run that step as `vb_migrator`) |

Error mapping:

| Database error | API response |
| --- | --- |
| `VBX_STAFF_SESSION_INVALID` | 401 `STAFF_REAUTH` |
| `VBX_FORBIDDEN` | 403 |
| `VBX_REASON_REQUIRED`, `VBX_INVALID` | 422 |
| `VBX_SELF_CHANGE`, `VBX_LAST_SUPER_ADMIN`, `VBX_IS_SELLER`, `VBX_NOT_ELIGIBLE` | 409 |
| `VBX_NOT_FOUND` | 404 |
| `VBX_INVALID_TOKEN` | 400 |

These calls need integration tests in the API PR.

## 6. Residual risks and dependencies

- **Login and password reset.** With AUD-01 alone, `vb_app` can still insert `refresh_tokens`, and `reset_password` accepts a reset token that `vb_app` inserted (refresh-tokens review, RT03). This no longer turns into staff power without the second factor. The refresh-tokens remediation (0009a/0009b) closes it for every account: login is verified in the database, the mail worker alone receives reset links, and 0009b removes `vb_app`'s access to `refresh_tokens` and to `reset_password`.
- **`become_seller` still trusts the user id from the API.** The impact is limited to making a buyer the seller of a shop that buyer already owns.
- **The permission rules exist in two places.** They mirror `PERMISSIONS` in `packages/shared` (`staff:manage` = Super Admin; `users:manage` = Super Admin and Support). A change there must change these functions too.
- **pgcrypto access on Supabase.** On Supabase, `vb_owner` may need `USAGE` on schema `extensions`. Granting it is an operator step that needs approval. 0008a checks for it and refuses with a clear message.

## 7. Open question for the owner

1. The owner decision names sellers. The draft also lets Support disable and re-enable **buyer** accounts (with a reason), as `users:manage` does today. Keep that, or limit Support to seller accounts?
