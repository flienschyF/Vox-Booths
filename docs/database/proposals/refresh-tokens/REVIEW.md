# Review: `refresh_tokens` privileges (high priority)

Status: **review and proposal**. Nothing is applied and no hosted change is approved. Evidence comes from a disposable local replica of migrations 0001–0007 (`run-review.sh`).

**Update 2026-11-12:** at the owner's request the high-severity findings (RT01, RT03) are now covered by a concrete, tested remediation proposal (0009a/0009b). See [README.md](README.md). It goes further than the options in section 3: password verification moves into the database (3.2 with RT01 closed instead of only audited), and reset links go only to a mail worker (3.3).

## 1. How the table is used today

`refresh_tokens` holds two kinds of credential, told apart only by the id prefix:

| Prefix | Purpose | Lifetime | Written by |
| --- | --- | --- | --- |
| `rt_` | login session (web cookie `vb_refresh`, mobile body) | 30 days | `issueRefresh()` at login, register, seller apply; `rotateRefresh()` on every refresh |
| `pr_` | password-reset link | 1 hour | `issueRefresh(id, 'pr')` in `POST /api/auth/password-reset` |

- The token is 32 random bytes. Only its SHA-256 is stored.
- `vb_app` holds `SELECT, INSERT` on the whole table and `UPDATE (revoked_at)` (migration 0004).
- The only database rule on these rows is `refresh_expiry_valid` (`expires_at > created_at`).

## 2. Findings (reproduced as `vb_app`, every probe rolled back)

```
REPRODUCED RT01 | kind=risk | role=vb_app | expect=ok | vb_app can mint a login session for any user, including a Super Admin
    ->  user_id   aud_super_1
REPRODUCED RT02 | kind=risk | role=vb_app | expect=ok | vb_app chooses the expiry and the creation time freely (a 100-year session, a backdated row)
    ->  result   confirmed: 100-year session stored
REPRODUCED RT03 | kind=risk | role=vb_app | expect=ok | vb_app can create a password-reset token for any user and use it: account takeover without the email
    ->  user_id   aud_super_1  result 
REPRODUCED RT04 | kind=risk | role=vb_app | expect=ok | A revoked session (logout, disable, password reset) can be revived by clearing revoked_at
    ->  user_id   aud_buyer
REPRODUCED RT05 | kind=info | role=vb_app | expect=ok | vb_app can read every token hash (SHA-256 of 32 random bytes: not reversible, but not needed either)
    ->  readable_hashes   2
REPRODUCED RT06 | kind=info | role=vb_app | expect=ok | No limit on active sessions per user
    ->  result   confirmed: 1000 active sessions for one user
PROTECTED  RT07 | kind=protected | role=vb_app | expect=error (permission denied) | vb_app cannot change a token's owner or expiry after insert
    -> psql:/home/claude/m3/VoxBazaar-main/docs/database/proposals/refresh-tokens/probes/RT07.sql:4: ERROR: permission denied for table refresh_tokens
PROTECTED  RT08 | kind=protected | role=vb_app | expect=error (permission denied) | vb_app cannot delete tokens
    -> psql:/home/claude/m3/VoxBazaar-main/docs/database/proposals/refresh-tokens/probes/RT08.sql:4: ERROR: permission denied for table refresh_tokens
PROTECTED  RT09 | kind=protected | role=vb_app | expect=ok | A reset token is not accepted as a login session (id prefix check in rotateRefresh)
    ->  result   confirmed: reset token refused as login session
```

| Id | Severity | Finding |
| --- | --- | --- |
| RT01 | **High** | Any code running as `vb_app` can mint a login session for any account by inserting a hash of a token it chose. The next `/api/auth/refresh` with that token signs in as that user (Super Admin included). |
| RT03 | **High** | The same works for password-reset tokens, so an account can be taken over without access to its email. This also undermines the AUD-01 `reset_password` function, which trusts any valid `pr_` row. |
| RT04 | **Medium** | `UPDATE (revoked_at)` also allows `revoked_at = NULL`, which revives a session that was logged out or revoked by a password reset or a disable. The refresh route still rejects disabled users, but logout and password-reset revocation can be undone. |
| RT02 | **Medium** | `vb_app` chooses `expires_at` and `created_at` freely: a 100-year session, a backdated or future-dated row. The 30-day / 1-hour policy exists only in API code. |
| RT06 | Low | No limit on active sessions per user, so a bug or abuse can create unlimited rows. |
| RT05 | Info | `vb_app` can read every hash. The hashes are not reversible, but the runtime only ever needs a lookup by hash. |
| RT07–RT09 | protected | `vb_app` cannot change the owner or expiry after insert, cannot delete rows, and a reset token is not accepted as a login session. |

Why it matters: after AUD-01 stage 3, `vb_app` can no longer give anyone a role. But as long as it can mint sessions and reset tokens, a bug or an injection can still act **as** any buyer or seller, and can change any password. For staff accounts, the AUD-01 second factor still blocks privileged actions.

## 3. Proposal (in priority order)

### 3.1 Quick hardening (additive, no API change), proposed `0009a`

- **Trigger `refresh_tokens_guard`** (BEFORE INSERT OR UPDATE):
  - forces `created_at = now()` on insert;
  - limits `expires_at` to `now() + 30 days` for `rt_` and `now() + 1 hour` for `pr_`;
  - rejects any other id prefix;
  - rejects un-revoking (`revoked_at` from a value back to NULL);
  - rejects changing `token_hash`, `user_id` or `expires_at`.
- **Partial unique index**, so only one active `pr_` token can exist per user. A new reset request revokes the previous one first, which needs an API change, or the trigger revokes it.

Effect: RT02 and RT04 are closed, and RT03 is limited to one live token for at most one hour. Today's API keeps working, because it already uses these lifetimes.

### 3.2 Session functions, revoke direct access (API transition, then `0009b`)

**Functions** (`SECURITY DEFINER`, audited):
- `create_login_session(user_id) returns token`: the database generates the token. It refuses disabled accounts and caps active sessions per user (e.g. 20, revoking the oldest).
- `rotate_login_session(token) returns (user_id, new_token)`: atomic. It refuses disabled accounts.
- `revoke_login_session(token)` and `revoke_all_my_sessions(token)`.
- `request_password_reset(email) returns token or NULL`: at most 3 per hour per account; earlier reset tokens are revoked.

**Then revoke** `SELECT`, `INSERT` and `UPDATE` on `refresh_tokens` from `vb_app`.

Effect: tokens can only be created with database-enforced lifetimes, caps and audit, and nobody can revive or read them. **Residual risk:** login still trusts the API, because the database cannot verify an argon2 password. A bug that calls `create_login_session` with the wrong id can still sign in as that user (RT01 becomes audited and rate-limited, not impossible).

### 3.3 Strongest option for password reset: a mail outbox `vb_app` cannot read

- `request_password_reset(email)` writes the raw token into an outbox table that only a separate, minimal mailer role (`vb_mailer`) can read. That role runs in its own small worker and only sends email.
- `vb_app` never sees the reset token, so neither a bug nor an injection in the API can complete RT03.

This costs a second database role, a worker process and its secret. Recommended before launch if password reset is in scope.

### 3.4 Sequencing with AUD-01

| Order | Step | Depends on |
| --- | --- | --- |
| 1 | `0008a` (AUD-01 additive) and `0009a` (quick hardening) | can ship together; both are additive |
| 2 | API release: staff sessions, account functions, session functions | 1 |
| 3 | `0008b` and `0009b` (revocations) | 2 is live; all staff enrolled |
| 4 | optional: mail outbox (3.3) | 3 |

## 4. Questions for the owner

1. Approve 3.1 as the next proposal to draft and test in full (trigger, partial index, regression probes)?
2. Is the mail outbox (3.3) acceptable architecture for launch, or should 3.2 be the target?
3. What cap on active sessions per account (proposal: 20)?

## 5. Reproduce

```bash
initdb -D /tmp/vbrt -U supabase_admin -A trust && pg_ctl -D /tmp/vbrt -o "-p 55454 -k /tmp -c listen_addresses=''" -l /tmp/vbrt.log start
PGHOST=/tmp PGPORT=55454 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) docs/database/proposals/refresh-tokens/run-review.sh
```
