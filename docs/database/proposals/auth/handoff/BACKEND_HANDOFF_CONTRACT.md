# Backend handoff: final database contract for four functions (revision 8)

Date: 2026-11-16. Applies to the **frozen revision 8** candidates (tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`). These four functions are byte-identical in the revision 9 proposal, which changes only the mailer.

The backend can integrate against this page **without reading the SQL**. Every row was checked against the function source and against a local PostgreSQL 16 run (test ids in brackets). Every documented error outcome was also produced once, as `vb_app`, by [`contract-probes.sql`](contract-probes.sql.draft.txt), with the output in [`contract-probes-result-r8.txt`](contract-probes-result-r8.txt) (state 0011, rolled back). Nothing here authorizes a hosted step.

## 0. Rules for every call

| Rule | Detail |
| --- | --- |
| Role | the API connects as `vb_app`. All four are `SECURITY DEFINER`, owned by `vb_owner`, `search_path = pg_catalog, voxbazaar, pg_temp` |
| Grants needed | `EXECUTE` to `vb_app` only. **0008** grants `review_shop`, `submit_verification` and `create_staff_user`. **0009** grants `open_staff_session(text,text,text)` and **revokes** the two-argument form. No table grant is needed for these calls |
| Parameters | bound parameters only (Bun `sql` tagged template), never `sql.unsafe` (R1). `statement_timeout` and `lock_timeout` ≤ 3 s (R2) |
| Credentials | staff tokens, TOTP codes and enrollment tokens are credentials: never log them, never return them in errors (R3) |
| Error classification | use the **SQLSTATE plus the message prefix** `^VBX_[A-Z_]+`. SQLSTATE `42501` alone is ambiguous: it is used both by `VBX_STAFF_SESSION_INVALID` / `VBX_FORBIDDEN` and by PostgreSQL's own "permission denied" when a grant is missing. A `42501` **without** a `VBX_` prefix is a deployment error → 503 `AUTH_UNAVAILABLE` (as PR #67 does for reset) |
| Not before the cutover | before 0010 the old direct writes still work; switch the routes behind a feature flag. After 0010 the direct writes fail with "permission denied" |

**Suggested helper:**
```ts
const vbx = (e: any) => /^VBX_[A-Z_]+/.exec(String(e?.message ?? ''))?.[0]
// state = databaseSqlState(e); code = vbx(e)
// if (state === '42501' && !code) -> 503 AUTH_UNAVAILABLE (missing grant / wrong deployment)
```

## 1. `open_staff_session`: Marketplace Admin sign-in (second factor)

```sql
voxbazaar.open_staff_session(p_login_session_id text, p_user_id text, p_code text)
  RETURNS TABLE (session_token text, expires_at timestamptz)
```

| Item | Contract |
| --- | --- |
| When | right after a successful password sign-in of an `admin` account: `issue_verified_login(user_id, verified_hash)` returns `session_id`; pass that as `p_login_session_id` |
| Success | exactly 1 row. Put `session_token` in the staff cookie / `x-staff-token`. `expires_at` = now + 8 h (absolute); idle timeout 30 min |
| Refusal | **0 rows, never an error**, in every one of these cases, so the response cannot reveal which: wrong or replayed code; login session not live or belonging to another user (X28); account not active admin; no **confirmed** second factor; second factor locked (5 failures → 15 min; an expired lock starts a new count, X29). → **401 `INVALID_MFA`** with one message |
| Side effects | a wrong code is counted and **commits**, so call it in autocommit, not inside a transaction you may roll back. Success writes the audit row "Staff session opened" |
| Binding | the staff session is born bound to `p_login_session_id`. Logout, sign-out everywhere, password change, disable, theft detection and the session cap all end it (X28, K27) |
| Errors | only deployment errors: `42501` without `VBX_` → 503 `AUTH_UNAVAILABLE` |
| Not available | `open_staff_session(user_id, code)` (two arguments) is not executable by `vb_app` after 0009 (X27). There is **no** `bind_staff_login` |
| On every admin request | `auth_session_active(user_id, sid)` is true only while that bound staff session is live (K27), and `staff_token_bound(user_id, sid, staff_token)` checks the pairing |

```ts
const [st] = await sql`select session_token, expires_at from open_staff_session(${issued.session_id}, ${u.id}, ${String(totp ?? '')})`
if (!st) fail(401, 'INVALID_MFA', 'The code is not valid. Try again.')
```

## 2. `submit_verification`: seller identity data (INFORM Consumers Act)

```sql
voxbazaar.submit_verification(p_user_id text, p_shop_id text, p_data jsonb)
  RETURNS TABLE (shop_id text, verification_status text, data_digest text)
```

| Item | Contract |
| --- | --- |
| Replaces | `PUT /api/seller/verification`'s direct `UPDATE verifications SET status, data, submitted_at` (refused after 0010, P12) |
| Caller | the signed-in seller: `p_user_id` from the verified access token; `p_shop_id` = that user's shop |
| Precondition | the `verifications` row exists. The "Open Your Shop" flow inserts `verifications (shop_id)`, which `vb_app` keeps the right to do |
| Success | 1 row: `verification_status = 'submitted'`, `data_digest` = SHA-256 hex of the stored JSON (see §3) |
| Re-submission | allowed while the status is not `verified`. Each submission replaces the data and the digest |
| Parameter | send the JSON as text and cast: `${JSON.stringify(data)}::jsonb`; it must be a JSON **object** |

| SQLSTATE | Prefix | Meaning | HTTP / API code |
| --- | --- | --- | --- |
| `42501` | `VBX_FORBIDDEN` | the shop is not owned by this user, or the user is not active | 403 `FORBIDDEN` |
| `22023` | `VBX_INVALID` | `data` is not a JSON object | 422 `VALIDATION_ERROR` (field `data`) |
| `P0002` | `VBX_NOT_FOUND` | no verification row for the shop | 404 `NOT_FOUND` (an API flow bug: create it at "Open Your Shop") |
| `55000` | `VBX_ALREADY_VERIFIED` | verified data cannot be changed by the seller (review finding F1) | 409 `CONFLICT` ("Contact support to change verified details") |

## 3. `review_shop`: Marketplace Admin seller review (approve, reject, suspend, feature)

```sql
voxbazaar.review_shop(p_session_token text, p_shop_id text, p_status text, p_reason text, p_featured boolean,
                      p_verification_digest text)
  RETURNS TABLE (shop_id text, shop_status text, shop_status_reason text, shop_featured boolean)
```

| Item | Contract |
| --- | --- |
| Replaces | `PATCH /api/admin/sellers/:id`'s direct `UPDATE shops SET status, status_reason, featured` and `UPDATE verifications SET status = 'verified'` (refused after 0010, P11, P12) |
| Who | staff session with permission `sellers:review` (Super Admin, Moderator). Support gets `VBX_FORBIDDEN` (X25) |
| Arguments | `p_status` ∈ `approved`, `rejected`, `suspended`, `pending`, or **NULL = unchanged**. `p_featured` NULL = unchanged. At least one must be set. `p_reason` is **required (5–500 chars)** for `rejected` / `suspended`, optional (≤ 500) otherwise; it is what the seller sees |
| Digest | when approving a shop that has a **submitted** verification, `p_verification_digest` must equal the digest of the submission the reviewer saw; otherwise `VBX_STALE` (W22). Pass NULL when not approving or when there is no submitted verification |
| Getting the digest for the admin page | in the admin query (`vb_app` may SELECT `verifications`): `encode(sha256(convert_to(v.data::text, 'UTF8')), 'hex') AS data_digest`. Verified locally to equal `submit_verification`'s `data_digest` byte for byte (including non-ASCII and nested data). Do **not** recompute it in JavaScript: `jsonb::text` key order and spacing differ from `JSON.stringify` |
| Success | 1 row with the new values. Approving also marks the submitted verification `verified` (W19). Every change is audited under the staff member's email |

| SQLSTATE | Prefix | Meaning | HTTP / API code |
| --- | --- | --- | --- |
| `42501` | `VBX_STAFF_SESSION_INVALID` | staff session missing, expired (8 h), idle (30 min), revoked, or the account is no longer active staff | 401 `STAFF_REAUTH` |
| `42501` | `VBX_FORBIDDEN` | role lacks `sellers:review` | 403 `FORBIDDEN` |
| `22023` | `VBX_INVALID` | nothing to change, or unknown status | 422 `VALIDATION_ERROR` |
| `22023` | `VBX_REASON_REQUIRED` | missing or too short / long reason | 422 `VALIDATION_ERROR` (field `reason`) |
| `P0002` | `VBX_NOT_FOUND` | no such shop | 404 `NOT_FOUND` |
| `55000` | `VBX_STALE` | the verification changed after it was shown | 409 `CONFLICT` ("Reload and review again") |

## 4. `create_staff_user`: add a new staff account

```sql
voxbazaar.create_staff_user(p_session_token text, p_id text, p_email text, p_password_hash text, p_full_name text,
                            p_staff_role text)
  RETURNS TABLE (user_id text, enrollment_token text)
```

| Item | Contract |
| --- | --- |
| Replaces | `POST /api/admin/staff`'s direct `INSERT INTO users … role = 'admin'` (refused after 0010) |
| Who | staff session with `staff:manage` (Super Admin only) |
| Arguments | `p_id` = `uid('usr')`; `p_email` already **lower-case and trimmed** (CHECK `users_email_normalized`); `p_password_hash` = Argon2id PHC string from `hashPassword()` (CHECK `users_password_hash_format`); `p_staff_role` ∈ `super_admin`, `support`, `moderator` |
| Success | 1 row: the new user id and an **enrollment token** (72 h, single use). The new staff member cannot use Marketplace Admin until they enroll TOTP with it (`staff_mfa_begin` / `staff_mfa_confirm`) |
| Enrollment token delivery | it is a credential. Show it **once** to the Super Admin, to hand over out of band, until a mail template exists. The mail outbox accepts only `password_reset` (CHECK constraint); an enrollment template would need a migration. Never log it |
| **Existing account** (the route's "promote existing buyer" branch) | use `set_staff_role(staff_token, target_id, staff_role, reason)`, which returns `user_id, role, staff_role, status, enrollment_token`. A reason (5–500) is required. Sellers are refused with `23514 VBX_IS_SELLER` → 409. Self-change: `42501 VBX_SELF_CHANGE` → 403. Demoting the last Super Admin: `VBX_LAST_SUPER_ADMIN` → 409 |

| SQLSTATE | Prefix / constraint | Meaning | HTTP / API code |
| --- | --- | --- | --- |
| `42501` | `VBX_STAFF_SESSION_INVALID` | as in §3 | 401 `STAFF_REAUTH` |
| `42501` | `VBX_FORBIDDEN` | not a Super Admin | 403 `FORBIDDEN` |
| `22023` | `VBX_INVALID` | staff role missing or unknown | 422 `VALIDATION_ERROR` (field `staffRole`) |
| `23505` | unique violation (`users_email_key` / primary key) | email (or id) already exists | 409 `EMAIL_TAKEN`. Check first and use `set_staff_role` for an existing buyer |
| `23514` | `users_email_normalized`, `users_password_hash_format`, `users_staff_role_matches_role` | malformed input (an API bug) | 500, with an internal log of the constraint name only |

## 5. Grants checklist (machine-checked in `privileges/baseline-0010.txt` / `-0011.txt`)

```
function voxbazaar.create_staff_user(text,text,text,text,text,text) | vb_app | EXECUTE
function voxbazaar.open_staff_session(text,text,text)               | vb_app | EXECUTE
function voxbazaar.review_shop(text,text,text,text,boolean,text)    | vb_app | EXECUTE
function voxbazaar.submit_verification(text,text,jsonb)             | vb_app | EXECUTE
(not granted) voxbazaar.open_staff_session(text,text), verification_digest(jsonb), staff_actor(text,text)
```

The startup check the backend already runs (`assertAuthSchema`) can add `has_function_privilege('voxbazaar.review_shop(text,text,text,text,boolean,text)', 'EXECUTE')`, and the same for the other three, so a missing grant fails fast instead of at the first request.
