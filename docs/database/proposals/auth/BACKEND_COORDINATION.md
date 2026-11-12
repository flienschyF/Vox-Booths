# Backend coordination: sessions, P1 logout-vs-refresh race, and auth migrations

For the backend team. The database side is proposed in this folder and tested locally. Nothing is applied, and no migration number is taken until both teams agree. **Please answer section 6** so the backend fix and these drafts become one design instead of two migrations touching `refresh_tokens`.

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
| **Issuance** | `issue_login_session(user_id)`, called **only after the API's Argon2id check**. It refuses disabled accounts (**K10**), enforces the throttle (`VBX_LOCKED`, **Q02**), caps 20 active sessions per account (**K09**), and audits staff sign-ins |
| **Throttle** | `login_allowed(email)` before the password check, `record_login_failure(email)` after a wrong password; 10 per 15 min per normalised email; identical for unknown emails (**Q04**) |
| **Password reset** | `request_password_reset(email)` returns nothing; the link goes to the mail worker (`vb_mailer`: `claim_outbox` / `complete_outbox` / `fail_outbox`). `complete_password_reset(token, argon2id_hash)` ends every session |
| **Today's API during the transition** | a trigger gives every token inserted the old way its own session, so the old code keeps working (**Y01–Y04**) and existing tokens are backfilled |

## 3. Function contract for the API

All functions are `SECURITY DEFINER` and executable by `vb_app` only.

| Function | Returns | Errors (SQLSTATE / message prefix) → suggested HTTP |
| --- | --- | --- |
| `login_allowed(email)` | boolean | none; false → 429 `RATE_LIMITED` (same message for every email) |
| `record_login_failure(email)` | void | none |
| `issue_login_session(user_id)` | `session_id, refresh_token` | `42501 VBX_LOCKED` → 429; `42501 VBX_FORBIDDEN` → 403 `ACCOUNT_DISABLED` |
| `rotate_login_session(refresh_token)` | 0 or 1 row `user_id, session_id, refresh_token` | no row → 401 `UNAUTHENTICATED` |
| `logout_session(refresh_token)` | boolean (false = unknown token) | none; always clear the cookie |
| `logout_all_sessions(refresh_token)` | number of sessions ended | none |
| `request_password_reset(email)` | void | none; always the same 200 response |
| `complete_password_reset(token, argon2id_hash)` | user id | `42501 VBX_INVALID_TOKEN` → 400 `INVALID_TOKEN`; `22023 VBX_INVALID` → 422 |

### Route sketch (the backend owns the code)

**`POST /api/auth/login`**
1. `if !login_allowed(email)` → 429.
2. Load the user (or a dummy hash) and run the Argon2id verify **for unknown emails too** (equal timing).
3. On failure: `record_login_failure(email)` → 401.
4. On success: `issue_login_session(u.id)` → set the cookie with `refresh_token`.
5. For staff, continue with the 0008 TOTP step.

**`POST /api/auth/refresh`** → `rotate_login_session(cookie)`.

**`POST /api/auth/logout`** → `logout_session(cookie)`, then clear the cookie. The server decides; the client race no longer matters.

**Access tokens (JWT, 15 min).** They stay valid until they expire after logout. For immediate effect, add the `session_id` as a `sid` claim and check `login_sessions` on sensitive routes. That would be a small read-only function; we can add it if you want it in 0009.

## 4. Numbering, stages and rollback (one plan instead of two migrations)

| No. | Content | Kind | Replaces the earlier drafts |
| --- | --- | --- | --- |
| 0008 | staff identity (TOTP, staff sessions), account functions, account shape rules | additive | AUD-01 `0008a` |
| 0009 | session lineage and atomic rotation (**P1**), token guard, throttle, reset outbox | additive | refresh-tokens `0009a`, and **the backend's planned P1 migration** |
| — | API release using the functions, plus the mail worker | code | — |
| 0010 | revoke `vb_app`'s direct writes on `users` and all access to `refresh_tokens` | revocation | AUD-01 `0008b` and refresh-tokens `0009b` |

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

- Use the functions in section 3 for register (`issue_login_session` after insert), login, refresh, logout, seller apply, password reset and admin account changes (0008 functions).
- Add a mail worker process with its own credentials (`vb_mailer`): loop `claim_outbox` → send → `complete_outbox`, or `fail_outbox` on error.
- Add integration tests for the error mapping and for the race. The database side is already covered by L20–L22.
- Feature-flag the switch, so a rollback of the API release does not need a database rollback.

## 6. Questions for the backend team

1. Does your P1 fix already define a lineage or family model, ids, or a planned migration number? If so, which fields? We will align 0009 to them rather than add a second design.
2. Is the 10-second grace for concurrent refreshes from two tabs right for the web client, or does the client already serialise refreshes?
3. Do you want the `sid` claim and a `session_active(session_id)` check, so logout also ends access tokens immediately?
4. Which mail provider and retry policy will the worker use? The database allows 5 attempts with a 5-minute lease.
5. Can you run the Option B spike from [PASSWORD_VERIFICATION_ASSESSMENT.md](PASSWORD_VERIFICATION_ASSESSMENT.md)?
