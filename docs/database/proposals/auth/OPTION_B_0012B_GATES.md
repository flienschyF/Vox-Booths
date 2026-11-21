# 0012b one-way credential transition: prerequisites, recovery and acceptance gates (no implementation)

Date: 2026-11-16. Owner decision of 09:41: "0012b — IMPLEMENTATION AND EXECUTION NOT YET APPROVED. The irreversible credential transition requires a separate approval."

**No 0012b SQL was written or run.** This page only says what 0012b would contain, what must be true before it is approved, how a failure is recovered, and how acceptance is shown.

## 1. What 0012b would change (for the approval request; not drafted)

| Step | Effect | Reversible? |
| --- | --- | --- |
| b1 | revoke EXECUTE on `issue_verified_login(text,text)` from `vb_app` | yes (grant again) |
| b2 | revoke table SELECT on `users` from `vb_app`; grant column SELECT on every column except `password_hash` | yes |
| b3 | revoke the old forms `become_seller(text,text)` and `submit_verification(text,text,jsonb)` from `vb_app` (SH1 closed) | yes |
| b4 | add a BEFORE INSERT/UPDATE trigger that keeps only `params + salt` in `users.password_hash` (the trigger of 0012a has already stored the verifier); rewrite every existing row the same way | **no: the digests are gone.** Today's `Bun.password.verify` can no longer check any password |
| b5 | relax `users_password_hash_format` / `complete_password_reset`'s check to accept the stripped form | yes, but meaningless without the digests |

After b1–b4: R10 / RT01 should PASS. With `vb_app` privileges only, no session can be obtained without the password.

## 2. Prerequisites (all must hold; each is evidence, not an intention)

| # | Prerequisite | Evidence required |
| --- | --- | --- |
| P1 | 0008–0011 promoted and applied with written approvals; revision 9 mailer hard-expiry in force before 0011 | approval records; PG17 gate results |
| P2 | 0012a applied in the target environment with written approval, and its checks re-run there (PV0012a, SF0012a, backfill count = user count) | run log with file SHA-256 |
| P3 | API release on **every** instance signs in only with `login_parameters` + `login_with_digest`, sign-up follows with `login_with_digest`, seller steps send `sid` | release tag; grep showing no `issue_verified_login`, `checkPassword` or `Bun.password.verify` call in `apps/api/src` |
| P4 | the 6 `select * from users` queries (`lib/auth.ts:39`, `admin.ts:162,177`, `auth.ts:41,62`, `seller.ts:52`) list columns explicitly; `returning *` on `users` removed | backend PR; a test as a role without `password_hash` SELECT |
| P5 | `db/seed.ts` and test fixtures work with column-level SELECT | CI green on a database with b2 applied |
| P6 | **zero digest mismatches** over an observation window (owner sets N days; we propose ≥ 7 days and ≥ 1 000 successful digest sign-ins), measured as: a correct password (Bun verify true on the old path, in shadow mode) but no row from `login_with_digest` | metric dashboard; shadow-mode log of booleans only, never digests |
| P7 | logging closed: `log_parameter_max_length = 0`, `log_parameter_max_length_on_error = 0`, `auto_explain` off or with `log_parameter_max_length = 0`; `pg_stat_statements` shows `$n` placeholders only; the API logs no request bodies | read-only re-run of `SUPABASE_LOGGING_REVIEW.md` checks (L1/L2) |
| P8 | **0011 live and the mailer verified** (reset is the only recovery path after b4, see §4) | 0011 canary with observer (RESET_0011_VALIDATION.md G2) |
| P9 | backup taken immediately before b4, with restore tested on a throwaway copy, and the backup access restricted (it holds the old digests) | restore drill log |
| P10 | numbering decision B9 (OPTION_B_0012A.md §7) taken | owner note |

## 3. Credential-migration impact

| Who | Impact of 0012b |
| --- | --- |
| Buyers, sellers, staff with an account before 0012b | none if P6 holds: they sign in with the same password (their verifier was backfilled by 0012a) |
| Sessions already issued | none: b1–b4 do not touch `login_sessions` or `refresh_tokens` |
| Old API instance still running after 0012b | its sign-in **fails**: it reads `password_hash`, which it no longer may (b2). P3 prevents this |
| Operator tooling that reads `password_hash` | must move to the owner role or be retired |
| A future parameter upgrade (stronger `m/t`) | only at sign-in: the API derives with the old parameters, then calls a rehash function with the new parameters, salt and digest (to be designed with 0012b; not in 0012a) |

## 4. Recovery strategy and failure handling

| Failure | Detection | Response |
| --- | --- | --- |
| F1 b1–b3 break a route (missing grant, `select *` left over) | 42501 without a `VBX_` prefix → 503 `AUTH_UNAVAILABLE`; startup `assertAuthSchema` fails fast | re-grant the revoked privilege (reversible), fix the API, retry |
| F2 mismatch after b4 (B1 realised: runtime, encoding or parameter bug) | sign-in success rate drops; canary accounts fail | **no rollback of the digests is possible.** Options, in order:<br>1. fix the API's derivation, since the verifiers are correct if the backfill was correct;<br>2. restore the pre-b4 backup into the owner-only column (P9). This is an operator action on a maintenance window and loses no sign-ups if done from the backup's digests joined by user id;<br>3. forced password reset campaign through 0011 (P8). |
| F3 b4 interrupted half way | one transaction; nothing is half applied | re-run |
| F4 a user cannot sign in after b4 (individual) | support ticket | password reset (0011). No support person ever sees or sets a password |
| F5 suspected digest leak in logs | log review | treat as a password leak for the affected accounts: revoke their sessions, force reset, rotate log storage |

The pre-b4 backup (P9) is the only way back from b4 without resets. It must be deleted on a fixed date after acceptance (we propose 30 days), because it contains the old password-equivalent digests.

## 5. Acceptance gates (measured after 0012b, before calling RT01 closed)

| Gate | Pass condition |
| --- | --- |
| G-R10 | the backend's PG17 gate R10 / RT01 **PASS**: as `vb_app` there is no readable hash, `issue_verified_login` is not executable, and a session for another user cannot be minted |
| G-SH1 | the old seller forms are not executable by `vb_app`; the new forms refuse a forged or foreign `sid` (O-B17/O-B18 re-run) |
| G-EQ | every canary account (buyer, seller, each staff role) signs in after b4; success rate is not below the 7 days before |
| G-PV | the privilege collector equals a reviewed `baseline-0012b.txt`; verifier pins updated and reviewed |
| G-LOG | P7 re-checked after b4; no digest in `pg_stat_statements`, `pg_stat_activity` or error logs |
| G-ENUM | unknown email and wrong password: same status, same body, comparable timing (API test) |
| G-DOC | RISK_REGISTER RT01 moved to closed with these results attached; the backup deletion date recorded |

## 6. What the owner would be asked to approve (when the time comes)

1. 0012b file and SHA-256, the environment, and the maintenance window.
2. Explicit acceptance that b4 is one-way for credentials, and the recovery order in §4.
3. The observation window N for P6.
4. The backup retention date (P9).
