# Option B feasibility spike: Argon2id in the API, SHA-256 check in the database

Status: **spike results, not an implementation proposal.** Owner decision 2026-11-13: Option B is approved for a feasibility spike only. The existing Argon2id authentication model stays unchanged: no code, schema or hosted change.

**Idea (from [PASSWORD_VERIFICATION_ASSESSMENT.md](PASSWORD_VERIFICATION_ASSESSMENT.md) §4).** The API keeps doing Argon2id. The database stores SHA-256 of the raw Argon2id digest in a table `vb_app` cannot read, and issues a session only when the API presents the matching digest. This would close RT01.

**Scripts:**
- [`spike/option-b-spike.ts`](spike/option-b-spike.ts) for the API side;
- [`spike/run-spike.sh`](spike/run-spike.sh) for the database side, on an enrolled local replica.

## 1. Argon2id compatibility

**Can the API recompute the raw digest of hashes created today?** Yes, with **no new dependency**. Bun 1.4.4 ships `node:crypto` `argon2` (async) and `argon2Sync`.

| Check | Result |
| --- | --- |
| Hashes made by today's `hashPassword()` (`Bun.password`, Argon2id `m=65536, t=2, p=1`, 32 B salt, 32 B digest): raw digest recomputed from password + salt + parameters | **6/6 equal**: ASCII, UTF-8 with accents, CJK, 202-character, 8-character, and leading/trailing spaces (passwords are hashed as given, as today) |
| Wrong password gives a different digest | 6/6 |
| Sync and async variants give the same bytes | yes |
| `Bun.password.verify` still accepts the stored strings (model unchanged) | yes |
| Database side: today's PHC strings split in SQL into a readable `$argon2id$v=19$m=…,t=…,p=…$<salt>$` and a verifier `sha256(digest)` | **6/6 verifiers equal SHA-256 of the API's digest.** Existing accounts could migrate in place, with no password reset. |

**Caveats**
- `node:crypto.argon2` exists in Bun 1.4.4 and Node ≥ 24.7, not in Node 22. The API runs on Bun, so this is fine, but the project brief's target stack (Node 22 + Fastify) would need Node 24 or a library.
- **Pin the runtime version and keep an equivalence test in CI** (the spike script is that test).
- **Parameters come from the stored string.** A future parameter change (for example `m=…`) works per account, as with PHC strings today.

## 2. Performance (2-vCPU sandbox)

| Operation | Time |
| --- | --- |
| `node:crypto.argon2` (async), one login | 107 ms |
| `Bun.password.verify`, one login (today) | 116 ms |
| 4 concurrent async digests | 274 ms wall time; the event loop kept running (248 timer ticks of 1 ms in that window) |
| Database: SHA-256 compare plus session insert | under 1 ms (the comparable `validate_access_session` measured under 0.1 ms per call) |

**Conclusion:**
- **API CPU:** unchanged; the same Argon2id work, just a different call.
- **Database CPU:** negligible. This compares with about 220 ms per login if bcrypt ran in the database (Option A, withdrawn).
- **Implementation rule:** use the async `argon2`. `argon2Sync` would block the event loop for about 100 ms per login.

## 3. Security boundaries

| Data | Where it lives | Who can read it | If it leaks |
| --- | --- | --- | --- |
| Password | user's browser → API memory, during the request only | API process | full account access here and anywhere it is reused |
| Raw Argon2id digest (32 B) | API memory during login; sent once to the database as a function parameter | API process; the database function | **password-equivalent for this site only.** Useless on other sites; cannot be reversed to the password. |
| Salt and parameters | `users.password_hash` without the digest | `vb_app` (it needs them to compute the digest) | nothing; salts are public by design |
| Verifier `sha256(digest)` | new table, no `vb_app` privilege | owner and migrations only | a database dump attacker still has to brute-force Argon2id (salt and parameters are known, the digest is not). This is the same offline cost as today's PHC strings. |

**What Option B would change for an attacker running as `vb_app`** (bug or SQL injection):
- **Today:** they can read every full PHC string, including the digest, and mint sessions directly.
- **After 0010 (Option C):** they cannot mint sessions directly, but they can still call `issue_login_session(any id)`. This is RT01, narrowed.
- **With Option B:** they would need the digest. They can no longer read it (the PHC string loses the digest; the verifier is unreadable and is only a hash of it), and computing it requires the password. **RT01 would be closed.**

**What it does not change:**
- A compromised API host sees passwords as users type them, under every option.
- An offline brute-force against a stolen database costs Argon2id, as today.

## 4. Credential handling rules (for an implementation proposal)

1. **Bound parameters only, and short timeouts:** apply `SUPABASE_LOGGING_REVIEW.md` R1–R3. The digest is a credential.
2. **Do not keep the digest.** Compute it, pass it, then overwrite the buffer (`fill(0)`, as the spike does). Never log it, never return it, never put it in error messages.
3. **Equal timing for unknown emails.** Compute a digest against a fixed dummy salt with today's parameters, so unknown emails take the same time.
4. **Atomic password change.** Registration, password reset and future password changes write parameters, salt and verifier together through one database function. The plain password never reaches the database.
5. **Keep the old path during transition.** Keep the full PHC string until every account has a verifier, then drop the digest part in a revocation step. The same pattern as 0010.
6. **Constant-time comparison.** The database compares `sha256(presented digest)` with the stored verifier. Both are hashes, so a timing difference reveals nothing usable.

## 5. Open points before an implementation proposal

- **Backend:** confirm the API runtime pin (Bun ≥ 1.4.4) and CI equivalence test, the async usage, and how the login route is restructured (two DB calls: read salt and parameters, then present the digest).
- **Database:** a draft (proposed **0012**, after the 0011 reset cutover) with `user_credentials`, `login_with_digest`, an in-place migration of existing hashes, and tests. It will be drafted only after the owner accepts these spike results.
- **Owner:** decide whether RT01 must be closed before production, which would make 0012 part of the launch plan.
