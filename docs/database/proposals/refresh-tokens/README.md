# Refresh-token remediation proposal (high-severity findings first)

Status: **proposal for review**. Nothing is applied, no hosted migration is approved, and no API code is changed. The findings are described in [REVIEW.md](REVIEW.md). This document is the proposed fix, prioritised as the owner asked: **RT01 (unauthorized session creation)** and **RT03 (password-reset token generation)** first.

Drafts:
- [`0009a_session_credentials_additive.sql.draft.txt`](0009a_session_credentials_additive.sql.draft.txt), SHA-256 `492d6314a23722f173d551a7d1ca313032d404c4f007fa2f899c5dc448dadbd7`
- [`0009b_revoke_session_writes.sql.draft.txt`](0009b_revoke_session_writes.sql.draft.txt), SHA-256 `78b85f9ff5e85bedf94ef21a3b4ac8e6a56b298bbe132d63c851942b490ff31d`

Both depend on AUD-01 0008a/0008b and follow the same three stages: additive → API transition → revocation.

## 1. How each finding is closed

| Finding | Fix | Evidence |
| --- | --- | --- |
| **RT01 (High)**: `vb_app` can mint a login session for any account | A session can only come from one of three places: a **password check inside the database** (`login_with_password`), a **registration** (`register_account`), or an **existing valid session** (`rotate_login_session`). The password verifier is bcrypt over SHA-256 (pgcrypto) in `user_credentials`, which `vb_app` cannot read. 0009b removes all `vb_app` privileges on `refresh_tokens`. | N02–N04, N17; R01; RT01 probe now refused |
| **RT03 (High)**: `vb_app` can create a password-reset token and use it | `request_password_reset(email)` returns **nothing**. The database creates the link and puts it only in `mail_outbox`, which only the mail worker role `vb_mailer` can take (`claim_outbox`). The worker clears the token once the mail is sent; expired links are cleared, never sent. 0009b also closes the AUD-01 `pr_` path (`reset_password`). | N08–N16, N19–N21, E01; R02, R05; RT03 probe now refused |
| RT02 (Medium): free expiry and creation time | Guard trigger: `created_at = now()`, lifetimes 30 days / 1 hour (+5 min clock tolerance), only `rt_` / `pr_` kinds | G01–G03, G05 |
| RT04 (Medium): revived sessions | Guard trigger: a token can only be revoked, once; no other column can change | G04; R04 |
| RT05 (Info): hashes readable | 0009b revokes SELECT | R03 |
| RT06 (Low): unlimited sessions | at most 20 active sessions per account; the oldest are revoked | N22 |

**Other rules, enforced in the database:**
- **Password policy:** 8–256 characters, with a letter and a number (N18).
- **Login lockout:** 10 wrong passwords lock password login for 15 minutes (N06).
- **No account enumeration:** an unknown email costs the same time as a wrong password and returns `invalid`. A reset request for an unknown email does nothing and raises nothing (N16).
- **Reset limit:** at most 3 reset links per account per hour, and a new link revokes the previous one (N15).
- **Reset ends every session:** a completed reset ends all login and staff sessions (N12).
- **Disabled accounts:** they get no session, either at login or on refresh (N23, N24).

**Staff sign-in end to end:** the password is verified in the database, then the TOTP second factor (N25).

## 2. What remains trusted, honestly

- **`register_account` creates accounts as asked.** Anyone can register, so this grants nothing that a visitor cannot already do.
- **The mail worker sees reset links.** That is unavoidable for sending email. It is a separate, minimal process with its own database role. That role can only claim outbox rows and mark them sent (N19–N21). It cannot read accounts.
- **Full compromise of the API host.** Out of scope, as in AUD-01: such an attacker can capture passwords as users type them.

## 3. Costs and checks before any hosted step

- **Password hashing moves into PostgreSQL.** bcrypt cost 12 takes about 0.2–0.3 s of database CPU per login or registration. The login lockout and the API rate limits bound it. Size this on the target plan.
- **Plain passwords travel API → database inside function parameters,** over the TLS connection. Before deployment, confirm on the Supabase project that statement and parameter logging cannot record them (`log_statement`, `log_min_duration_statement`, `log_parameter_max_length*`, `pg_stat_statements` settings). This is a read-only check, but it needs approval.
- **pgcrypto in schema `extensions` must be usable by `vb_owner`.** 0008a already checks this, and 0009a also checks for `crypt` and `gen_salt`.
- **New role `vb_mailer`** (LOGIN, no other rights) is created by the operator in the bootstrap roles script. 0009a refuses until the role exists (M01).
- **Existing accounts.** 0009b refuses while any active account lacks a database verifier (M03). Supabase Development has no accounts today. Elsewhere, existing users get a verifier by completing a password reset. The tests simulate this step with an owner insert.

## 4. Rollout (with AUD-01)

| Step | What | Gate |
| --- | --- | --- |
| 1 | `0008a`, `0009a` (additive; today's API keeps working: AUD-01 C01–C06, here C01–C03) | operator creates `vb_mailer`; pgcrypto usable |
| 2 | API release: staff sessions (TOTP), `register_account`, `login_with_password`, `rotate_login_session`, `revoke_login_session`, `request_password_reset`, `complete_password_reset`; new mail worker process | integration tests in the API PR |
| 3 | staff enroll their second factor; existing accounts reset passwords if any | 0008b and 0009b prechecks pass |
| 4 | `0008b`, `0009b` (revocation) | owner approval of the reviewed digest |

API mapping for step 2:

| Route | Today | Proposed |
| --- | --- | --- |
| `POST /api/auth/register` | INSERT user, `issueRefresh` | `register_account(id, email, name, password, argon2id hash)` returns the session |
| `POST /api/auth/login` | argon2 check in the API, `issueRefresh` | `login_with_password(email, password)` returns `ok` / `invalid` / `disabled` / `locked`, mapped to 200 / 401 / 403 / 429 |
| `POST /api/auth/refresh` | `rotateRefresh` | `rotate_login_session(token)` |
| `POST /api/auth/logout` | `revokeRefresh` | `revoke_login_session(token)` |
| `POST /api/auth/password-reset` | `issueRefresh('pr')`, the API sends the email | `request_password_reset(email)`; the **mail worker** sends the email |
| `POST /api/auth/password-reset/confirm` | `rotateRefresh('pr')` + UPDATE | `complete_password_reset(token, password, argon2id hash)` |
| `POST /api/seller/apply` (new visitor) | INSERT user, `issueRefresh` | `register_account` then `become_seller` (AUD-01) in one transaction |
| new worker `mailer` | — | loop: `claim_outbox(10)` → send → `complete_outbox(id)`; credentials: `vb_mailer` only |

The argon2id `users.password_hash` column stays during the transition so the old API keeps working. A later clean-up can stop requiring it.

## 5. Test evidence (local only)

`run-tests.sh` builds 0001–0007, applies AUD-01 0008a, enrolls staff, then runs 0009a → cases → existing accounts get verifiers → 0008b + 0009b → cases → an end-to-end reset with the real roles → the original RT probes. Full output: [TEST_RESULTS.md](TEST_RESULTS.md).

| Group | Cases | After 0009a | After 0009b |
| --- | --- | --- | --- |
| Apply guards (`vb_mailer` missing, existing data, accounts without verifier) | M01–M05 | 2/2 | 3/3 |
| Today's API statements still work | C01–C03 | 3/3 | — |
| Guard trigger | G01–G05 | 5/5 | 5/5 |
| New login, session and reset functions, role boundaries | N01–N24 | 23/23 | 23/23 |
| Staff sign-in end to end (password + TOTP) | N25 | — | 1/1 |
| Direct access closed | R01–R05 | — | 5/5 |
| End-to-end reset with the real roles | E01 | — | pass |
| Original probes RT01–RT04 | — | — | all refused |

## 6. Open questions for the owner

1. Approve the mail-worker design (separate process and role) for password reset?
2. Approve moving password verification into PostgreSQL (bcrypt via pgcrypto) as the fix for RT01, given the CPU and logging checks in §3?
3. Lockout and limits: 10 failures / 15 min, 3 reset links per hour, 20 sessions per account. Acceptable?
