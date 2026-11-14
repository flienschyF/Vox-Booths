# Option B feasibility spike: Argon2id in the API, SHA-256 check in the database

Status: **spike results, not an implementation proposal.** Owner decision 2026-11-13: Option B is approved for a feasibility spike only. The existing Argon2id authentication model stays unchanged: no code, schema or hosted change.

**Idea (from [PASSWORD_VERIFICATION_ASSESSMENT.md](PASSWORD_VERIFICATION_ASSESSMENT.md) §4).** The API keeps doing Argon2id. The database stores SHA-256 of the raw Argon2id digest in a table `vb_app` cannot read, and issues a session only when the API presents the matching digest. This would close RT01.

**Scripts:**
- [`spike/option-b-spike.ts`](spike/option-b-spike.ts.draft.txt) for the API side;
- [`spike/run-spike.sh`](spike/run-spike.sh.draft.txt) for the database side, on an enrolled local replica.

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
| Database: SHA-256 compare plus session insert | under 1 ms (the comparable `auth_session_active` measured under 0.1 ms per call) |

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
- **After 0010 (Option C):** they cannot mint sessions directly, but they can still call `issue_verified_login(any id, its readable hash)`. This is RT01, narrowed.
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

## 6. Comparison with the hash-wasm proposal (owner request 2026-11-14)

Owner request: compare the Bun 1.4.4 native Argon2 results with the backend's earlier **hash-wasm** proposal, and recommend the safest, lowest-dependency implementation. This is a recommendation only: Option B is not implemented, and 0012 is not drafted.

**Limits of this comparison**
- Package installs are blocked in the database team's sandbox, so hash-wasm itself was **not run** here. Its rows below come from its design and documentation, and the backend should confirm them with its own measurement.
- The backend's proposal text sits in PR #64–#66, which the database team cannot read yet. This section is revised once the export arrives.

| Criterion | Bun native `node:crypto.argon2` (async) | hash-wasm `argon2id` |
| --- | --- | --- |
| New dependency | **none** (part of the runtime) | one npm package (zero transitive dependencies), to pin and review on every update |
| Same digest as today's `Bun.password` hashes | **measured: 6/6 equal** (§1) | expected (same Argon2id spec); must be proven with the same equivalence test |
| Where the work runs | libuv **threadpool**: the event loop keeps serving requests. Measured with 8 concurrent logins: 542 ms wall, longest stall 4 ms, 490 timer ticks (`spike/event-loop.ts`) | WebAssembly runs **on the calling JS thread**. Its maintainer recommends moving heavy hashing to a worker ([hash-wasm#46](https://github.com/Daninet/hash-wasm/issues/46)). Main-thread equivalent measured here with `argon2Sync`: 8 logins 924 ms wall, **no timer fired during the whole run** (event loop blocked) |
| Extra code needed to be safe in a server | none | a worker pool (or `Bun.Worker`) around it; otherwise every login stalls all requests for ~100 ms |
| Runtime coupling | needs Bun ≥ 1.4.4, or Node ≥ 24.7, where the API is marked "release candidate" (stability 1.2) in the Node 24.8 docs; **not in Node 22** (the brief's target stack) | runs on any runtime with WebAssembly, including Node 22 |
| Supply-chain surface | the runtime the API already trusts | an extra package and its WebAssembly binary |

**Recommendation: Bun native `node:crypto.argon2`, async only**, under these conditions:
1. Pin the API runtime (Bun ≥ 1.4.4) in `package.json` engines and CI.
2. Keep the spike's equivalence test in CI: raw digest equals today's `Bun.password` hash for the six cases.
3. Never use `argon2Sync` in request handling.
4. Re-evaluate only if the API moves to Node 22 (the brief's target stack). Then the choice is Node ≥ 24.7, or hash-wasm **inside a worker pool**, with the same equivalence test.

hash-wasm on the main thread is **not recommended** for a server: one login blocks every other request.

**Still open (owner):** whether RT01 must be closed before production. Option B (0012) is drafted only after explicit approval.
