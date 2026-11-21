# Backend coordination: sessions, P1 logout-vs-refresh race, and auth migrations

For the backend team. The database side is proposed in this folder and tested locally. Nothing is applied, and no migration number is taken until both teams agree.

**Owner decision 2026-11-13:**
- There will be **one** unified session-lineage implementation, coordinated directly between the database and backend teams.
- Access tokens must be invalidated **immediately** after logout: a `sid` claim plus database validation, see §3a.
- The 10-second refresh window is accepted for testing only.

**Revision 5 (2026-11-13).** The functions below are now executable candidate migrations, applied by the repository's own executor in the tests. Plan, ordering, blockers: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Changes that affect the API:
- **Shop review** goes through `review_shop(staff_session_token, shop_id, status, reason, featured)`. After 0010, `PATCH /api/admin/sellers/:id` can no longer update `shops.status`, `status_reason` or `featured`, or set a verification to `verified`, directly.
- `set_user_status` and `become_seller` now return one row (`user_id, role, staff_role, status` / `user_id, role, shop_id`).
- **Password reset:** `request_password_reset` and `complete_password_reset` are executable by `vb_app` only after the **0011 cutover** ([MAILER_CONTRACT.md](MAILER_CONTRACT.md)). Until then the reset routes stay behind their flag.
- **Disabling an account** now ends its login sessions in the same transaction (trigger, including today's direct UPDATE). The `sid` check fails at once, and re-enabling never revives them (K24).
- The forward migrations stay out of `manifest.json` until both teams have aligned and the owner approves. Please do not take numbers 0008–0012 in another branch.

**Revision 6 (2026-11-14), contract changes after the AI cross-session review.** Full table: [CONTRACTS.md](CONTRACTS.md).
- `issue_verified_login(user_id, password_hash)` (revision 7 adopts the backend's name): pass the exact hash the Argon2id check used. A reset in between returns no row (sign in again).
- Revision 7: one session model with the backend. `auth_session_active` and `staff_token_bound` keep the backend's names. Full matrix: [BACKEND_COMPATIBILITY.md](BACKEND_COMPATIBILITY.md).
- **Staff login:**
  - `open_staff_session(login_session_id, user_id, code)`, with the `session_id` of the user's own login.
  - The two-argument form is closed.
  - Logging out of that login (or any other revocation) ends the staff session too.
- **Seller verification:**
  - `submit_verification(user_id, shop_id, data)` replaces the direct `UPDATE verifications`.
  - `review_shop(…, verification_digest)` must send back the digest of the submission the reviewer saw (`VBX_STALE` → 409 otherwise).
- **Mail worker:** `claim_outbox` returns `claim_token`; `complete_outbox(id, claim_token)` and `fail_outbox(id, claim_token, error)`.

**Coordination status:** the database team has no read access to the backend branches. Please share the P1 fix and the session-revocation amendment (PR #65/#66: branch name, or a ZIP) and answer §6, so 0009 is aligned to your design rather than added next to it.

## 1. The P1 race, as reproduced on the database

Today's statements:
- `rotateRefresh()`: `UPDATE refresh_tokens SET revoked_at … WHERE token_hash = h AND revoked_at IS NULL RETURNING user_id`, then `INSERT` a new token.
- `revokeRefresh()` (logout): `UPDATE … WHERE token_hash = h AND revoked_at IS NULL`.

When a refresh and a logout carry the same token at the same time:
1. The refresh's UPDATE locks the row.
2. The logout waits on that lock, then re-checks `revoked_at IS NULL`, which is no longer true, so it matches **nothing**.
3. The refresh inserts the new token and commits.

Result: the user is "logged out", but the new token is valid for 30 days. The test runner reproduces this with today's statements (control **L19**: "the logout matched nothing and the token issued by the racing refresh is still valid").

## 2. Proposed database design (draft 0009)

| Concept | Implementation |
| --- | --- |
| **Session lineage** | table `login_sessions` (one row per sign-in on one device); `refresh_tokens.session_id` points to it; `refresh_tokens.replaced_by` links each rotated token to its successor |
| **Atomic rotation** | `rotate_login_session(token)` locks the session row (`FOR UPDATE`), re-reads the token under the lock, revokes it, inserts the successor, and returns `(user_id, session_id, refresh_token)`, all in one function and one transaction |
| **Server-authoritative logout** | `logout_session(token)` accepts the current **or an already-rotated** token of the session, locks the session and revokes the whole lineage, including a token that a racing refresh just issued (**L20**). A refresh that arrives after the logout gets nothing (**L21**) |
| **Reuse / theft detection** | presenting a rotated token more than 10 s after its rotation revokes the whole session (`reuse_detected`, audited, **K02**); within 10 s (two tabs) the late request just gets nothing and the session survives (**K01**, **L22**) |
| **Sign out everywhere** | `logout_all_sessions(token)` also ends staff sessions (**K06**) |
| **Issuance** | `issue_verified_login(user_id, password_hash)`, called **only after the API's Argon2id check**. It refuses disabled accounts (**K10**), enforces the throttle (`VBX_LOCKED`, **Q02**), caps 20 active sessions per account (**K09**), and audits staff sign-ins |
| **Throttle** | `login_allowed(email)` before the password check, `record_login_failure(email)` after a wrong password; 10 per 15 min per normalised email; identical for unknown emails (**Q04**) |
| **Password reset** | `request_password_reset(email)` returns nothing; the link goes to the mail worker (`vb_mailer`: `claim_outbox` / `complete_outbox` / `fail_outbox`). `complete_password_reset(token, argon2id_hash)` ends every session |
| **Today's API during the transition** | a trigger gives every token inserted the old way its own session, so the old code keeps working (**Y01–Y04**) and existing tokens are backfilled |

## 3. Function contract for the API

All functions are `SECURITY DEFINER` and executable by `vb_app` only.

| Function | Returns | Errors (SQLSTATE / message prefix) → suggested HTTP |
| --- | --- | --- |
| `login_allowed(email)` | boolean | none; false → 429 `RATE_LIMITED` (same message for every email) |
| `record_login_failure(email)` | void | none |
| `auth_session_active(user_id, sid)` | boolean | no row → 401 `UNAUTHENTICATED` |
| `review_shop(staff_token, shop_id, status, reason, featured)` (rev. 5) | `shop_id, shop_status, shop_status_reason, shop_featured` | `42501 VBX_STAFF_SESSION_INVALID` → 401; `42501 VBX_FORBIDDEN` → 403; `22023 VBX_REASON_REQUIRED` / `VBX_INVALID` → 422; `P0002 VBX_NOT_FOUND` → 404 |
| `issue_verified_login(user_id, password_hash)` | `session_id, refresh_token` | `42501 VBX_LOCKED` → 429; `42501 VBX_FORBIDDEN` → 403 `ACCOUNT_DISABLED` |
| `rotate_login_session(refresh_token)` | 0 or 1 row `user_id, session_id, refresh_token` | no row → 401 `UNAUTHENTICATED` |
| `logout_session(refresh_token)` | boolean (false = unknown token) | none; always clear the cookie |
| `logout_all_sessions(refresh_token)` | number of sessions ended | none |
| `request_password_reset(email)` (after 0011) | void | none; always the same 200 response |
| `complete_password_reset(token, argon2id_hash)` (after 0011) | user id | `42501 VBX_INVALID_TOKEN` → 400 `INVALID_TOKEN`; `22023 VBX_INVALID` → 422 |

### Route sketch (the backend owns the code)

**`POST /api/auth/login`**
1. `if !login_allowed(email)` → 429.
2. Load the user (or a dummy hash) and run the Argon2id verify **for unknown emails too** (equal timing).
3. On failure: `record_login_failure(email)` → 401.
4. On success: `issue_verified_login(u.id, u.password_hash)` → set the cookie with `refresh_token`.
5. For staff, continue with the 0008 TOTP step.

**`POST /api/auth/refresh`** → `rotate_login_session(cookie)`.

**`POST /api/auth/logout`** → `logout_session(cookie)`, then clear the cookie. The server decides; the client race no longer matters.

### 3a. Access-token revocation (required by the owner)

- **Issuing.** Every access token gets `sid` (the `session_id` returned by `issue_verified_login` and `rotate_login_session`) next to `sub`. A refresh keeps the same `sid` (K22).
- **Checking.** On **every** authenticated request, after the JWT signature check, call `auth_session_active(sub, sid)`, which returns `user_id, role, staff_role, shop_id`. No row → 401 `UNAUTHENTICATED`. Use the returned role and shop instead of a second `users` query, so `requireUser` costs one database call, as today.
- **What it catches immediately:**
  - logout (K15)
  - logout inside the 10-second window (K16)
  - a `sid` used with a different `sub` (K17)
  - a disabled account (K18)
  - theft detection (K19)
  - a password reset (K20)
  - sign out everywhere (K21)
  - the session cap (K23)
- **Cost:** under 0.1 ms per call inside the database (local measurement: 0.05–0.09 ms), plus one round trip.
- **Staff routes** additionally keep the 0008 staff session check.
- **Old tokens.** Tokens without `sid` (issued before the release) must be rejected once the release is live. A one-time forced sign-in is acceptable in development.

### 3b. Credential handling (from the read-only Supabase logging review)

- **R1:** call every auth function with **bound parameters** (Bun `sql` tagged templates). Never put a token, code or digest into SQL text.
- **R2:** set `statement_timeout` and `lock_timeout` to 3 s or less for auth calls. The platform logs statements of 10 s or longer with their parameters (`auto_explain`).
- **R3:** never log bodies, cookies or `Authorization` headers on auth routes; the mail worker never logs `payload`.

Details: [SUPABASE_LOGGING_REVIEW.md](SUPABASE_LOGGING_REVIEW.md).

## 4. Numbering, stages and rollback (one plan instead of two migrations)

| No. | Content | Kind | Replaces the earlier drafts |
| --- | --- | --- | --- |
| 0008 | staff identity (TOTP, staff sessions), account functions, account shape rules | additive | AUD-01 `0008a` |
| 0009 | session lineage and atomic rotation (**P1**), token guard, throttle, reset outbox | additive | refresh-tokens `0009a`, and **the backend's planned P1 migration** |
| — | API release using the functions, plus the mail worker | code | — |
| 0010 | revoke `vb_app`'s direct writes on `users`, all access to `refresh_tokens`, and shop review writes | revocation | AUD-01 `0008b` and refresh-tokens `0009b` |
| 0011 | grant the reset functions to `vb_app` (mailer cutover) | grant | — |
| 0012 | Option B, if accepted | — | — |

**Rollback.**
- Each step has a reverse draft, tested locally: reverse 0010, then 0009, then 0008 returns exactly to the 0001–0007 schema, and re-applying reproduces the same schema (**RB00–RB04**).
- The reverse drafts refuse the wrong order (**RB00**).
- Before 0010, rolling back the API release alone is always possible, because the old statements keep working.

**Privilege model after 0010**

| Role | Can do |
| --- | --- |
| `vb_app` | read `users` (login needs the hash); create plain buyer accounts and edit names; everything else on accounts and sessions only through the functions above and the 0008 functions |
| `vb_mailer` (new, operator-created) | `claim_outbox`, `complete_outbox`, `fail_outbox`; nothing else |
| `vb_migrator` | migrations and the operator functions (Super Admin bootstrap, staff enrollment links, recovery) |

## 5. What the backend change needs to include

- Use the functions in section 3 for register (`issue_verified_login` after insert), login, refresh, logout, seller apply, password reset, admin account changes and shop review (0008 functions, including `review_shop`).
- Add a mail worker process with its own credentials (`vb_mailer`): loop `claim_outbox` → send → `complete_outbox`, or `fail_outbox` on error.
- Add integration tests for the error mapping and for the race. The database side is already covered by L20–L22.
- Feature-flag the switch, so a rollback of the API release does not need a database rollback.

## 6. Questions for the backend team

1. Does your P1 fix already define a lineage or family model, ids, or a planned migration number? If so, which fields? We will align 0009 to them rather than add a second design.
2. Is the 10-second grace for concurrent refreshes from two tabs right for the web client, or does the client already serialise refreshes?
3. (Decided by the owner: `sid` plus `auth_session_active` is required.) Which routes, if any, are unauthenticated and must skip the check?
4. Which mail provider and retry policy will the worker use? The database allows 5 attempts with a 5-minute lease.
5. The Option B spike ran on the database side, with Bun 1.4.4 `node:crypto.argon2`: 6/6 digests equal, no new dependency ([OPTION_B_SPIKE.md](OPTION_B_SPIKE.md)). Please review §5 there (runtime pin, async use, login route shape).
