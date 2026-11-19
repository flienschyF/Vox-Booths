# RT01 / Option B: implementation analysis (no migration drafted)

Date: 2026-11-16. Status: **analysis for an owner decision.** Following the owner's instruction, **0012 has not been drafted or run**. This builds on [`../OPTION_B_SPIKE.md`](../OPTION_B_SPIKE.md):
- 6/6 Argon2id digests are equal;
- existing hashes split in SQL;
- Bun native async Argon2 is recommended over hash-wasm.

The backend code analysed is PR #67 (`033e620`).

## 1. The gap (RT01), as it stands in revision 8

| Step | What code running as `vb_app` (an API bug or SQL injection) can do today after 0010 |
| --- | --- |
| Read any account's `users.password_hash` | yes: `vb_app` keeps SELECT on `users` (the API needs the hash to verify) |
| Call `issue_verified_login(any_user_id, that_hash)` | yes: the hash fence stops races with a password change, not an attacker who can read the hash |
| Result | a valid login session and access token for **any buyer or seller**. Staff power still needs TOTP (`open_staff_session`) |
| Related residual (SH1) | `become_seller` and `submit_verification` also trust the API's `user_id` |

The backend's PG17 gate reports this as **RT01 FAIL** (R10), correctly.

## 2. Target design (what 0012 would contain if approved)

**Principle.** The database stores a **verifier** = SHA-256 of the raw Argon2id digest, in a table `vb_app` cannot read. Only someone who knows the password can compute the digest; the API computes it with the salt and parameters, and the database compares.

| Object | Purpose | `vb_app` access |
| --- | --- | --- |
| table `user_credentials (user_id PK → users, params text, salt bytea, verifier bytea, updated_at)` | `params` like `$argon2id$v=19$m=65536,t=2,p=1$`; 32-byte salt; verifier = `sha256(digest)` | **none** |
| `login_parameters(email) → (params, salt_b64)` | gives the API what it needs to compute the digest. For an unknown email it returns a **deterministic dummy salt** (keyed hash of the normalised email with a database-held secret, so it is stable per email and does not reveal existence) and the current parameters | EXECUTE |
| `login_with_digest(email, digest) → (user_id, session_id, refresh_token)` or no row | in one call:<br>• throttle check<br>• compare `sha256(digest)` with the verifier in constant time<br>• count a failure<br>• refuse disabled accounts<br>• enforce the session cap<br>• issue the session<br>• audit staff sign-ins | EXECUTE |
| `register_with_digest(id, email, full_name, params, salt, digest)` | sign-up; stores the verifier and issues the first session | EXECUTE |
| `complete_password_reset(token, params, salt, digest)` | the same reset rules as 0009, now storing a verifier | EXECUTE (still only after 0011) |
| `create_staff_user(…, params, salt, digest, …)` and the seller "new account" path | the same as today, with a verifier instead of a hash | EXECUTE |
| optional `rehash_on_login` arguments of `login_with_digest` | lets the API upgrade the parameters right after a successful login, without a second trust step | — |

**Closing SH1 in the same step.** `become_seller(user_id, shop_id)` and `submit_verification(user_id, …)` would take the request's `sid` and check `auth_session_active(user_id, sid)`. `vb_app` cannot read `login_sessions`, so it cannot forge a live `sid`.

**Privileges after the revocation step**
- `vb_app` loses EXECUTE on `issue_verified_login` (R10 then passes).
- `vb_app` loses SELECT on `users.password_hash`: column-level SELECT on the other columns.
- `users.password_hash` keeps only the parameters and salt, without the digest, or is dropped once nothing reads it.

## 3. Rollout (the same pattern as 0009 → 0010)

| Step | Content | Reversible? |
| --- | --- | --- |
| 0012a (additive) | table, functions, an **in-place backfill** of every PHC hash (split in SQL: salt and digest, then `sha256(digest)`), and a trigger keeping `user_credentials` in sync while the old path still writes `password_hash` | **yes**: the reverse drops the table and functions. Nothing is lost, because `password_hash` is untouched |
| API release | login, register, seller apply, reset, staff creation use the digest functions (behind a flag); equivalence canary accounts | yes (flag) |
| 0012b (revocation) | revoke `issue_verified_login` and the `password_hash` column SELECT from `vb_app`; strip the digest from `password_hash` | **one-way for credentials**: once the digest is stripped, today's `Bun.password.verify` can no longer verify anyone. Rolling back would mean forced password resets. The owner must accept this explicitly |

## 4. Credential-migration risks

| Id | Risk | Severity | Mitigation |
| --- | --- | --- | --- |
| B1 | the API's digest differs from the stored digest (runtime change, parameter or encoding bug), so **nobody can sign in** | High | spike 6/6. Pin Bun ≥ 1.4.4. CI equivalence test with real `Bun.password` hashes. Canary accounts in the window. 0012b only after N days of successful digest logins with zero mismatches (metric) |
| B2 | PHC encoding edge cases: unpadded base64, other `m/t/p`, non-Argon2id rows | Medium | parse per row. The 0012a precheck refuses any row that does not parse (count reported); 0008 already enforces the `$argon2id$` prefix |
| B3 | account enumeration through `login_parameters` (unknown email has no salt) | Medium | deterministic dummy salt and the same parameters. The API computes Argon2id for unknown emails as well (equal timing, as today's dummy hash) |
| B4 | the digest is **password-equivalent for this site**: it must never be logged | Medium | R1–R3 (bound parameters, ≤ 3 s timeouts, no body logging). Close L1/L2 (`log_parameter_max_length`, `auto_explain.log_parameter_max_length` = 0) **before** 0012 is live. Zero the buffer after use |
| B5 | one-way step 0012b (see §3) | Medium | keep 0012a reversible. 0012b needs a separate approval. A rollback plan for 0012b = forced reset campaign (needs 0011 live) |
| B6 | offline attack cost after a database leak | — | unchanged: the attacker still pays Argon2id per guess (`verifier = sha256(argon2id(...))`) |
| B7 | backend target stack Node 22 (brief) vs `node:crypto.argon2` (Node ≥ 24.7 / Bun) | Low (today) | the API runs on Bun. If it moves to Node 22, use hash-wasm **in a worker pool** with the same equivalence test |
| B8 | seed and test tooling insert `password_hash` directly | Low | seed through `register_with_digest` (or an operator function) |

## 5. Impact on the API (PR #67 code)

| Place | Today | With Option B |
| --- | --- | --- |
| `lib/auth.ts` `hashPassword` / `checkPassword` (`Bun.password`) | hash and verify PHC strings | `deriveDigest(password, params, salt)` with async `node:crypto.argon2`; `newCredential(password)` returns params, salt and digest. `Bun.password.verify` is no longer used |
| `routes/auth.ts` login (`select * from users where email`, `checkPassword`, `issue_verified_login`) | 3 steps | `login_parameters(email)` → derive → `login_with_digest(email, digest)`. `record_login_failure` and `login_allowed` become internal |
| `routes/auth.ts` register (direct `insert into users` + `issue_verified_login`) | direct insert | `register_with_digest` |
| `routes/auth.ts` reset confirm | `complete_password_reset(token, hash)` | `complete_password_reset(token, params, salt, digest)` |
| `routes/seller.ts` apply (new-account path inserts `users`) | direct insert | `register_with_digest`; then `become_seller(user, shop, sid)` |
| `routes/admin.ts` staff create | direct insert (to be replaced by `create_staff_user`, see the handoff contract) | `create_staff_user(…, params, salt, digest, …)` |
| **6 queries `select * from users`** (`lib/auth.ts:39`, `admin.ts:162,177`, `auth.ts:41,62`, `seller.ts:52`) | read every column | they **fail** once `password_hash` loses column SELECT. List the columns explicitly, or select from a view without the hash. This is mechanical, but every one must change before 0012b |
| `db/seed.ts` | `Bun.password.hash` → insert | through the digest function |
| tests | — | the equivalence test; R10 must turn PASS; timing test for unknown emails |

The API contract (paths, fields, status codes) does **not** change.

## 6. What 0012 must prove (acceptance tests, when drafted)

1. **R10 / RT01:** with `vb_app` privileges only, no session can be obtained for a user without that user's password (no hash readable, `issue_verified_login` not executable).
2. Every existing fixture account signs in after the backfill with its old password (equivalence on the real seed hashes).
3. A wrong digest is refused, counted and throttled in the database. Unknown email and wrong password produce identical results and comparable timing.
4. SH1: `become_seller` and `submit_verification` refuse a `sid` that is not live for that user.
5. The 0012a reverse restores the revision 8 (or 9) schema and privileges exactly (PV, SF, RB).
6. Logging: no digest in `pg_stat_statements`, `pg_stat_activity` or error logs under the R1–R3 rules (read-only re-check).

## 7. Decisions for the owner

1. Must RT01 be closed **before production**? Recommendation: **yes**. It is the only remaining way for an API compromise to take over arbitrary buyer and seller accounts.
2. Approve drafting **0012a** (additive, reversible) as a proposal on a disposable cluster, with the tests in §6.
3. Accept that **0012b** is one-way for credentials, and set its gate: N days of digest logins with zero mismatches, plus L1/L2 closed.
4. Backend capacity for §5, including the six `select *` queries.

Estimated database work for 0012a with tests: 3–4 days after approval. The backend changes are moderate (login, register, reset, seller apply, staff create, six queries, seed, tests).
