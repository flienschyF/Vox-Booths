# 0009 / backend compatibility matrix (revision 7, 2026-11-14)

**Source reviewed (read-only).** A git bundle of the backend branches, exported by the database team from GitHub:

| Ref | Commit |
| --- | --- |
| bundle SHA-256 | `51ecd2ee96274845d9d2c4da3a667ea1fcef549049521f62863234ebdb3a3657` |
| PR #64 | `31463d9` |
| PR #65 | `9295971` |
| PR #66 | `75eff89` |
| main | `de52f03` |

- The bundle verifies with complete history.
- The branches are stacked: #64 ⊂ #65 ⊂ #66, so #66 is the reference.
- No backend code was run. The repository was only read.

**Headline findings**
1. **No numbering conflict.** The backend's `apps/api/db/migrations/manifest.json` is byte-identical to ours (0001–0007). Its session work is an *unnumbered* amendment (`docs/database/proposals/session-revocation/SESSION_REVOCATION.sql.draft.txt`). The amendment asks the database team to fold it into 0009, which revision 7 does.
2. **One session model.** Revision 7 keeps `login_sessions` / `refresh_tokens.session_id` / `replaced_by` (shared by both sides). Wherever the backend's code calls a function, its name and argument order are kept. Its integrity rules are folded into 0009. Nothing is added next to 0009.
3. **The backend amendment is not executable as written.** The repository SQL policy refuses it (DO block, backslashes in `LIKE`, `RETURNS voxbazaar.users`, `DELETE FROM`). It also targets revision 3 (`staff_actor(text, text[])`, `new_refresh_token` OUT parameters). Revision 7 is its executable, policy-compliant form.

## 1. Functions the backend calls (PR #66 code)

| Backend call (file) | Revision 7 database | Status | Action |
| --- | --- | --- | --- |
| `auth_session_active(user_id, sid)` → boolean (`lib/auth.ts` `verifyAccess`; `assertAuthSchema`) | **same name and arguments**. Replaces our `validate_access_session`. Same backend semantics: active account, live session holding an unexpired refresh token; for staff, a live staff session bound to this login (8 h / 30 min, confirmed TOTP) | ✅ compatible | none |
| `issue_verified_login(user_id, observed_hash)` → `session_id, refresh_token`; no row when superseded (`routes/auth.ts` register/login, `routes/seller.ts` apply) | **same name, arguments and behaviour**. Replaces our `issue_login_session`; the one-argument form no longer exists, so the backend's RT01 probe R10 denial assertion holds. Throttle (`VBX_LOCKED`), disabled account (`VBX_FORBIDDEN`) and the 20-session cap remain | ✅ compatible | none |
| `login_allowed(email)`, `record_login_failure(email)` | same | ✅ | none |
| `rotate_login_session(token)` → `user_id, session_id, refresh_token` | same; lock order now account → session → token (backend amendment) | ✅ | **optional simplification:** use the returned `session_id` instead of calling `session_for_refresh` after rotating |
| `session_for_refresh(token)` (`lib/auth.ts` `sessionIdentity`, used only after a rotation) | **not provided**: `rotate_login_session` already returns `session_id` | ⚠ backend change | replace `sessionIdentity(rotated.token)` with the `session_id` from the rotation (one line) |
| `logout_session(token)` | same; also ends the staff session bound to that login | ✅ | none |
| `open_staff_session(user_id, totp)` then `bind_staff_login(refresh, staff_token)` (`routes/auth.ts` login) | **one call:** `open_staff_session(login_session_id, user_id, totp)`. The staff session is born bound (`staff_sessions.login_session_id`). The two-argument form is closed to `vb_app`. There is no `bind_staff_login`, and no window with an unbound staff token | ⚠ backend change | `open_staff_session(${issued.session_id}, ${u.id}, totp)`; delete the `bind_staff_login` call. Error handling unchanged (no row → `INVALID_MFA`) |
| `staff_token_bound(user_id, sid, staff_token)` (`routes/admin.ts` users PATCH) | **same name and arguments**, provided | ✅ | none |
| `set_user_status(staff_token, target, status, reason)`, `set_staff_role(staff_token, target, role, reason)` (`routes/admin.ts`) | same signatures; actor from the staff session; lock order fixed (review F8) | ✅ | none. The backend's error mapping (`VBX_REASON_REQUIRED`, `VBX_SELF_CHANGE`, `VBX_LAST_SUPER_ADMIN`, `VBX_IS_SELLER`, 42501) matches |
| `become_seller(user_id, shop_id)` (`routes/seller.ts`) | same | ✅ | none |
| `complete_password_reset(token, hash)` (`routes/auth.ts` confirm) | same signature; account locked first and other pending links revoked (amendment). **Executable by `vb_app` only after 0011** | ⚠ timing | until 0011, answer `/confirm` with the same `PASSWORD_RESET_UNAVAILABLE` 503 as `/password-reset` (today it would reach the database and get `42501`, mapped to 400 `INVALID_TOKEN`) |
| `/password-reset` returns 503 before any lookup | matches: `vb_app` has no EXECUTE on `request_password_reset` before 0011 | ✅ | none |

## 2. Writes the backend still makes directly that revision 7 closes at 0010

| Route (PR #66) | Direct write | Revision 7 path | After 0010 without the change |
| --- | --- | --- | --- |
| `PATCH /api/admin/sellers/:id` | `UPDATE shops SET featured / status / status_reason`; `UPDATE verifications SET status = 'verified'` | `review_shop(staff_token, shop_id, status, reason, featured, verification_digest)`; show the submission's digest to the reviewer, send it back on approval | permission denied |
| `PUT /api/seller/verification` | `UPDATE verifications SET status, data, submitted_at` | `submit_verification(user_id, shop_id, data)` → `data_digest`; `VBX_ALREADY_VERIFIED` → 409 | permission denied |
| `POST /api/admin/staff` | `INSERT INTO users … role = 'admin'` / `UPDATE users SET role, staff_role, status` | `create_staff_user(staff_token, …)` / `set_staff_role(…)`, which return the enrollment link (the backend README lists this "provisioning adapter" as still to do) | permission denied |
| Product moderation, reports, reviews, categories, settings, refunds | direct writes | AUD-01b phase 2 (`../aud-01/phase2/PLAN.md`) | unchanged (still allowed) |

## 3. Backend amendment rules: where each one landed

| Amendment rule | Revision 7 |
| --- | --- |
| `UNIQUE (id, user_id)` on sessions; token owner = session owner (composite FK) | ✅ `login_sessions_id_user`, `refresh_tokens_owner_matches_session` |
| successor FK and one parent per successor | ✅ `refresh_tokens_successor_exists`, `refresh_tokens_one_parent` |
| immutable session identity; a revocation is final | ✅ `login_sessions_guard` (K28) |
| revoke everything on password change or disable, in the same transaction; re-enable never revives | ✅ `users_disable_revokes_sessions` now fires on `status` and `password_hash` (K24, K29) |
| staff session bound to the login session; ending one ends the other | ✅, from the staff-session side (`staff_sessions.login_session_id`, born bound), instead of the amendment's `login_sessions.staff_session_id` set later. Same guarantee, no unbound window (X28, K27) |
| `auth_session_active` requires a live refresh token, and staff access a live bound staff session | ✅ (K27) |
| global lock order account → session → token; `logout_all` takes the account first | ✅ rotate, logout, logout_all, reset, the revoke helpers; account locks use `FOR NO KEY UPDATE`, so `staff_actor`'s `KEY SHARE` never waits on them |
| `staff_actor` takes the actor account before the staff session | **different, equivalent:** `staff_actor` takes `KEY SHARE`, which no session operation's `NO KEY UPDATE` conflicts with, so the order cannot deadlock. Measured: L02, 10 unstaggered rounds, 0 deadlocks |
| the 10-second reuse window never replays a successor | ✅ unchanged (K01, L22) |
| legacy JWTs and pre-cutover tokens are not trusted; forced reauthentication | ✅ **at 0010** (the maintenance cutover), not at 0009: every `ls_rt_…` session and legacy `pr_` link ends (M06b). 0009 stays additive, so the old API keeps working until the cutover |
| reset revokes other pending reset links | ✅ |
| amendment's `DELETE FROM login_throttle` | replaced by an UPDATE (the policy forbids DELETE in migrations); same effect |

## 4. Cutover and rollback: aligned plan

- **Maintenance cutover (both teams agree):**
  1. Pause authentication and drain all old API workers.
  2. Apply 0010.
  3. Verify the grants (`privileges/baseline-0010.txt`).
  4. Start the new API: `assertAuthSchema` passes only after 0010.
  5. Resume.

  0008 and 0009 can go before the window: they are additive, and the old API keeps working.
- **Rollback.**
  - After 0010, prefer a forward fix (the backend's position).
  - The reverse drafts remain for an owner-approved emergency. Running the old API again also requires signing-key rotation, because old JWTs carry no `sid` check (backend README). This is added to MAILER_CONTRACT.md §7 as a precondition.
- **Backend test fixture.** `apps/api/test/fixtures/pr62-auth.json` pins PR #62 **revision 3** (`d3a676b…`, the 0008 SQL with SHA `890a10f5…`). It must be re-pinned to revision 7: the files and SHA-256 values in `executor/candidates.json`. The backend's R1–R14 suite then runs against these candidates.

## 5. Remaining questions for the backend

1. Accept the two code changes in §1 (one-call `open_staff_session`; drop `session_for_refresh`) and the `/confirm` 503 until 0011.
2. Adopt `review_shop` / `submit_verification` / `create_staff_user` in the admin and seller routes (§2) before the 0010 cutover.
3. Re-pin the fixture to revision 7, then run R1–R14 against the candidates on PG17.11, which the backend environment has and the database sandbox does not. This would also close RISK_REGISTER.md PG17.
