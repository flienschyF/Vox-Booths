# Assessment: where should passwords be verified?

> **Owner decisions (2026-11-13):**
> - Option C is approved as the interim, for development and validation only; RT01 stays open in [RISK_REGISTER.md](RISK_REGISTER.md).
> - Option B is approved for a feasibility spike, and the spike was run: [OPTION_B_SPIKE.md](OPTION_B_SPIKE.md). 6/6 Argon2id digests are equal with no new dependency, and existing hashes can be split in SQL.
> - Option A stays withdrawn.

Status: **assessment for an owner decision**. The owner did not approve database-level password verification (revision 2.1, bcrypt in PostgreSQL). That design has been **withdrawn** from the drafts: 0009 keeps Argon2id verification in the API and never sends a plain password to the database.

The question this document answers: how do we close **RT01** (code running as `vb_app` can create a login session for any account) without weakening authentication or adding needless complexity?

## 1. Today's implementation (measured)

| Item | Value |
| --- | --- |
| Algorithm | Argon2id through `Bun.password` (`hashPassword` / `checkPassword` in `apps/api/src/lib/auth.ts`) |
| Parameters | `m=65536` (64 MiB), `t=2`, `p=1`, 32-byte salt, 32-byte digest, stored as a PHC string in `users.password_hash`. This is above the OWASP minimum for Argon2id (19 MiB, t=2, p=1). |
| Cost | about 130 ms per hash and 145 ms per verify on the 2-vCPU test sandbox, paid by the API process |
| Who can read the hash | `vb_app` (it needs it to verify) |
| Session issuance | after a successful verify, the API inserts a refresh token directly (RT01) |
| Login rate limit | in-memory, per IP and route, 20 per 10 minutes (`limit()` in `auth.ts`), lost on restart and not shared between instances |
| Enumeration | the login error message is the same, but an unknown email skips the Argon2id verify, so it answers about 140 ms faster (timing enumeration). Register says "email already exists" (a product choice). |

## 2. Options

| | A. bcrypt in PostgreSQL (rev. 2.1, withdrawn) | B. Split verifier: Argon2id in API, SHA-256 check in DB | C. API-trusted issuance, hardened (**in 0009 now**) | D. Separate auth service with its own DB role | E. External identity provider (e.g. Supabase Auth) |
| --- | --- | --- | --- | --- | --- |
| How | DB stores bcrypt(SHA-256(password)); the API sends the plain password to a DB login function | the salt and parameters stay readable; the DB stores SHA-256(Argon2id digest) in a table `vb_app` cannot read; the API recomputes the digest and the DB compares | the API verifies Argon2id, then calls `issue_verified_login(user_id, password_hash)`; the DB enforces throttle, cap and audit | a small service owns login and password hashes (role `vb_auth`); the API asks it to issue sessions | move accounts and sessions to a managed auth product |
| RT01 closed? | yes | yes: issuing a session needs the digest, which needs the password | **no, narrowed**: still possible for buyers and sellers by code running as `vb_app`; staff power still needs TOTP | yes for the API; moves to the auth service | yes, by design |
| Password hashing strength | weaker: bcrypt is not memory-hard | unchanged (Argon2id) | unchanged | unchanged | provider's choice |
| Plain password reaches the database | **yes** (logging risk) | no; a password-equivalent digest does (same logging rule as other tokens) | no | no | no |
| Database CPU per login | about 220 ms bcrypt-12 per attempt (measured), on the shared database | one SHA-256, negligible | none | none | n/a |
| Existing hashes | users must reset, or a dual-verify window | **converted in SQL, no user action**: the digest is inside the PHC string (salt 32 B / digest 32 B extraction tested on a real `Bun.password` hash) | unchanged | unchanged | migration and import needed |
| Backend change | medium | medium: needs an Argon2id library that hashes with a given salt (Bun.password cannot), e.g. `hash-wasm` or `@node-rs/argon2`; a new dependency to review | small | large: new service and deployment | very large |
| Operational complexity | two password systems during migration | low once shipped | lowest | a new service to run | vendor lock-in; rewrites API auth and the API contract |
| Recommendation | **not recommended** | **recommended next step, after a backend spike** | **ship now (0009)** | only if more auth features are planned | out of scope |

## 3. Why Option A is not recommended

- **It weakens the hash.** bcrypt is not memory-hard; Argon2id at 64 MiB is.
- **It puts plain passwords into PostgreSQL function parameters.** Whether they end up in logs depends on `log_statement`, `log_min_duration_statement`, `log_min_error_statement` (statement text on errors), `log_parameter_max_length*`, `auto_explain`, `pgaudit` and Supabase's log retention. One misconfiguration exposes passwords.
- **It loads the shared database with deliberate CPU work.** 220 ms per attempt means one vCPU handles about 4–5 logins per second, and an attacker can drive that cost.
- **It needs a migration of every account** (forced reset or a dual-verify window), while the gain over Option B is nil.

## 4. Option B in more detail (proposal for a spike, not a draft yet)

**Stored data**
- `users.password_hash` keeps only `$argon2id$v=19$m=…,t=…,p=…$<salt>$`, without the digest.
- `user_credentials.verifier` (no `vb_app` privilege) holds `sha256(digest)`.

**Login**
1. The API reads the salt and parameters, computes the raw Argon2id digest from the typed password, and calls `login_with_digest(email, digest)`.
2. The database compares SHA-256(digest) to the verifier, then applies the throttle, the active-account check, the cap and the audit, and issues the session.

**Registration and reset.** The API computes a new salt and digest, and the database stores parameters, salt and verifier.

**Migration.** One SQL statement splits every existing PHC string. No user action, no downtime. The parsing was tested on a real `Bun.password` hash: m=65536, t=2, p=1, 32-byte salt, 32-byte digest.

**What it closes.** A bug or injection running as `vb_app` can no longer create a session without the password, because the digest is a one-way function of the password and the stored verifier is a hash of the digest.

**What stays.**
- The digest is password-equivalent **for this site**. It must be treated like any other credential in logs. It is useless on other sites, unlike the plain password Option A would send.
- A compromised API host still sees passwords as users type them (out of scope, as for every option).

**Spike needed (backend team)**
- Choose and review an Argon2id library that accepts a given salt and returns raw bytes. Check that its output equals `Bun.password` for the same inputs.
- Measure CPU in the API.
- Note the API contract impact: none (same routes and responses).
- Note the `select *` impact: `users.password_hash` changes meaning.

## 5. Option C (what 0009 does now) and its compensating controls

- **Sessions only through functions** (after 0010, `vb_app` cannot read or write `refresh_tokens`). Every staff sign-in is audited.
- **Throttle:** 10 failures per 15 minutes per email, enforced in the database. Unknown emails behave identically (Q04).
- **Cap:** at most 20 active sessions per account (K09).
- **Lineage, theft detection and server-authoritative logout:** P1 race closed (L20–L22).
- **Staff:** privileged actions need a TOTP staff session (0008), so a minted login session does not give staff power.
- **Residual RT01:** code running as `vb_app` can still call `issue_verified_login` for a buyer or seller id. Options B or D close it.

## 6. Logging check needed before any hosted step (all options)

The 0008/0009 functions take raw credentials as parameters:
- refresh tokens
- reset links
- staff session tokens
- TOTP codes

A logged parameter is a usable credential. **Before deployment, run a read-only check on the Supabase project (needs approval):**
- `log_statement`
- `log_min_duration_statement`
- `log_min_error_statement`
- `log_parameter_max_length`
- `log_parameter_max_length_on_error`
- `pgaudit.*`
- `auto_explain.*`
- `pg_stat_statements.track`
- the Log Explorer retention

The expected safe values are documented in [README.md](README.md) §6.

## 7. Decision requested

1. Confirm Option C as the interim (it is what 0009 implements).
2. Approve a backend spike for Option B (library choice, equivalence test, CPU). If it succeeds, Option B becomes the next proposal (now numbered 0012; 0011 is the password-reset cutover), closing RT01.
3. Confirm Option A stays withdrawn.
