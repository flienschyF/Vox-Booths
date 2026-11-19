# Privileged-function and grant contracts (revision 6)

This is the single reference for the backend and the reviewers. The machine-checked forms are:
- the privilege allow-lists `privileges/baseline-<stage>.txt`;
- the reviewed function pins `privileges/reviewed-functions-<stage>.txt`.

Both are compared at every stage by `run-tests.sh` (PV, SF). If this page and those files disagree, the files win, and this page is a bug.

All functions are `SECURITY DEFINER`, owned by `vb_owner`, with `search_path = pg_catalog, voxbazaar, pg_temp`. They take **bound parameters only** (R1), and run with `statement_timeout` / `lock_timeout` of 3 s or less (R2).

## 1. Functions `vb_app` may execute (after 0011)

**Authorization basis:**
- **staff session**: `staff_actor(token, permission)` is the first statement. Requires an active admin with a confirmed TOTP; the session is at most 8 h old, idle under 30 min, and bound to a live login session.
- **login session**: the API's `sid` claim plus the user id.
- **API-attested user**: the API has authenticated the user; RT01-class residual, see RISK_REGISTER.md.
- **token**: possession of a single-use secret.

| Function (new or changed in rev. 6 in bold) | Basis | Returns | Errors → HTTP |
| --- | --- | --- | --- |
| `login_allowed(email)` | public pre-check | boolean | none; false → 429 |
| `record_login_failure(email)` | public | void | none |
| **`issue_verified_login(user_id, password_hash)`** (backend name, rev. 7) | API verified Argon2id against exactly this hash | `session_id, refresh_token`; **no row** if the hash changed meanwhile → 401 (sign in again) | `VBX_LOCKED` → 429; `VBX_FORBIDDEN` → 403 |
| `rotate_login_session(refresh_token)` | token | 0/1 row `user_id, session_id, refresh_token` | no row → 401 |
| `logout_session(refresh_token)` | token | boolean | none; also ends the staff session of that login session |
| `logout_all_sessions(refresh_token)` | token | count | none |
| **`auth_session_active(user_id, sid)`** (backend name, rev. 7) | login session; for staff accounts also a live staff session bound to it | boolean | false → 401 |
| **`staff_token_bound(user_id, sid, staff_token)`** (backend name, rev. 7) | login session + staff token | boolean | false → 401 `STAFF_REAUTH` |
| **`session_for_refresh(refresh_token)`** (backend name, rev. 8) | token | 0/1 row `user_id, session_id` | no row → 401 |
| **`open_staff_session(login_session_id, user_id, totp_code)`** | login session + TOTP | 0/1 row `session_token, expires_at` | no row → 401 (wrong code, locked, not staff, or another user's login session) |
| `close_staff_session(staff_token)` | token | void | none |
| `staff_mfa_begin(enrollment_token)` / `staff_mfa_confirm(enrollment_token, code)` | token | secret and URI once / boolean | `VBX_INVALID_TOKEN` → 400 |
| `create_staff_user(staff_token, id, email, hash, name, staff_role)` | staff session, `staff:manage` | `user_id, enrollment_token` | `VBX_STAFF_SESSION_INVALID` → 401; `VBX_FORBIDDEN` → 403; `VBX_INVALID` → 422 |
| `set_staff_role(staff_token, target, staff_role, reason)` | staff session, `staff:manage` | `user_id, role, staff_role, status, enrollment_token` | as above, plus `VBX_SELF_CHANGE` → 403; `VBX_LAST_SUPER_ADMIN` / `VBX_IS_SELLER` → 409; `VBX_REASON_REQUIRED` → 422 |
| `set_user_status(staff_token, target, status, reason)` | staff session, `users:manage` (Support: buyers and sellers only) | `user_id, role, staff_role, status` | as above; disabling ends every session at once |
| `reset_staff_mfa(staff_token, target, reason)` | staff session, `staff:manage` | enrollment link | as above |
| **`review_shop(staff_token, shop_id, status, reason, featured, verification_digest)`** | staff session, `sellers:review` | `shop_id, shop_status, shop_status_reason, shop_featured` | as above, plus `P0002 VBX_NOT_FOUND` → 404; **`55000 VBX_STALE`** → 409 (the verification changed since it was shown; reload) |
| `become_seller(user_id, shop_id)` | API-attested user (own shop only) | `user_id, role, shop_id` | `VBX_NOT_ELIGIBLE` → 409; `VBX_FORBIDDEN` → 403 |
| **`submit_verification(user_id, shop_id, data)`** | API-attested user (own shop only) | `shop_id, verification_status, data_digest` | `VBX_FORBIDDEN` → 403; `VBX_INVALID` → 422; **`55000 VBX_ALREADY_VERIFIED`** → 409 |
| `request_password_reset(email)` **(after 0011 only)** | public | void | none; always the same 200 |
| `complete_password_reset(token, argon2id_hash)` **(after 0011 only)** | token | user id | `VBX_INVALID_TOKEN` → 400; `VBX_INVALID` → 422 |

**API rules that go with these**
- **Admin seller page.** Show `verification_digest(data)` (returned by `submit_verification`, or computed by the API as SHA-256 of the JSON text the database returns) with the submission, and send it back on approval.
- **Staff login.** Sign in normally, then call `open_staff_session` with the `session_id` of that login.

## 2. Functions `vb_mailer` may execute

| Function | Returns | Rule |
| --- | --- | --- |
| **`claim_outbox(limit)`** | `id, to_email, template, payload, claim_token` | 5-minute lease; at most 5 attempts; links older than 1 h are never handed out |
| **`complete_outbox(id, claim_token)`** | boolean | only the current generation's token **and** an unexpired lease (revision 9 hard expiry); clears the reset token |
| **`fail_outbox(id, claim_token, error)`** | void | as above (token **and** unexpired lease); after the 5th failure the mail is dead and audited. A 5th attempt whose lease expired is dead-lettered by the next claim run |

Delivery is **at least once**: a worker slower than the lease can cause a second send, so a send must finish well inside 5 minutes.

## 3. Operator functions (no `vb_app` / `vb_mailer` EXECUTE; operator session `vb_migrator` → `SET ROLE vb_owner`, written approval)

- `bootstrap_super_admin(id, email, argon2id_hash, name)`;
- `operator_issue_staff_enrollment(user_id, reason)`: `NULL` reason for the first enrollment, a reason for recovery;
- the 0011 canary: `request_password_reset` in the operator session (MAILER_CONTRACT.md §6).

## 4. Grant contract for `vb_app` after 0011 (full list: `privileges/baseline-0011.txt`)

| Table | Kept | Removed by 0010 | Still open (AUD-01b phase 2 / payments) |
| --- | --- | --- | --- |
| `users` | SELECT; INSERT (`id, email, password_hash, full_name, created_at`); UPDATE (`full_name`) | table INSERT; UPDATE of `password_hash, role, staff_role, status, shop_id` | — |
| `refresh_tokens` | — | SELECT, INSERT, UPDATE | — |
| `shops` | SELECT; INSERT of the 8 "Open Your Shop" columns; UPDATE of profile columns | table INSERT; UPDATE of `status, status_reason, featured` | `founding` is still writable by the app (low) |
| `verifications` | SELECT; INSERT (`shop_id`) | table INSERT; every UPDATE | — |
| `products` | SELECT, INSERT, DELETE, UPDATE of listing columns | — | `status` (`removed`), `moderation_reason`, `featured` → phase 2 item 2 |
| `settings` | SELECT, INSERT, UPDATE (`value`) | — | **phase 2 item 1 (platform fee)** |
| `audit_log` | SELECT; INSERT (`actor, action`) | — | provenance column → phase 2 item 4 |
| `reviews`, `reports` | SELECT, INSERT; UPDATE (`reply, status` / `status, note`) | — | moderation columns → phase 2 items 5–6 |
| `categories` | SELECT, INSERT; UPDATE (`name, image, position, active`) | — | phase 2 item 7 |
| `refunds` | SELECT, INSERT | — | phase 2 item 3 (with payments) |
| `orders`, `payout_accounts`, `stripe_webhook_events`, `seller_transfer_operations`, `vendor_orders`, `threads` | as today (0004) | — | payments track (`orders.payment`, `payout_accounts.status`) |
| `login_sessions`, `login_throttle`, `password_resets`, `mail_outbox`, `staff_mfa`, `staff_sessions` | **nothing** | — | — |

`vb_mailer` has only USAGE on schema `voxbazaar` plus the three outbox functions. `PUBLIC` has EXECUTE on no `voxbazaar` function.
