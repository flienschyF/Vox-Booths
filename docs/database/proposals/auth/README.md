# Authentication and account security: consolidated design for AI cross-session review (revision 5)

Status: **proposals and local tests only**. Since revision 10 every test tool here is stored as `*.draft.txt` (the folder is documentation-only; `scripts/security/check-sql-proposals.mjs`) and runs only from a temporary copy: [handoff/SQL_GUARD_CORRECTION.md](handoff/SQL_GUARD_CORRECTION.md) §4. Nothing is applied, nothing is in `migrations/` or `manifest.json`, no API code is changed, and no hosted Supabase change is made or approved.

**Revision 5 (2026-11-13): executable candidates.** Start with [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), which answers the owner's coordination request: approach, ordering and ownership, dependencies, blockers and deliverables. In short:
- 0008–0011 now pass the repository's own migration SQL policy, with a minimal, tested policy v2;
- they are applied by the **real executor** on disposable clusters (`executor/`);
- every staff action derives its actor from an MFA-bound staff session, including **shop review**, which is new (`review_shop`). A catalog verifier checks it: source pins plus structural rules, with a negative control (revision 6; REVIEW_FINDINGS.md F3);
- a privilege collector and reviewed allow-lists cover every stage (`privileges/`);
- reset functions are granted to `vb_app` only by the **0011 cutover**, after the mail worker has delivered a canary ([MAILER_CONTRACT.md](MAILER_CONTRACT.md)).

Some sections below still describe revision 4; where they differ, IMPLEMENTATION_PLAN.md and the drafts are authoritative.

This folder brings together, as one numbered plan:
- **AUD-01** (staff identity, account privileges): `../aud-01/`
- **The refresh-token review** (RT01–RT06): `../refresh-tokens/REVIEW.md`
- **The backend's P1 logout-vs-refresh race**

The aim is one design and one set of migrations for `users` and `refresh_tokens`, not three competing ones.

## 0. Review package (revision 4, 2026-11-13)

| Document | What it is |
| --- | --- |
| this README | the consolidated design: numbering, stages, privilege model, rollback, tests |
| [RISK_REGISTER.md](RISK_REGISTER.md) | open and closed risks; **RT01 stays open and tracked** (Option C is interim, not production) |
| [BACKEND_COORDINATION.md](BACKEND_COORDINATION.md) | the contract with the backend, including the `sid` access-token revocation (§3a) and credential handling (§3b) |
| [SUPABASE_LOGGING_REVIEW.md](SUPABASE_LOGGING_REVIEW.md) | approved read-only review of the hosted logging configuration; requirements R1–R3, latent risks L1–L2 |
| [OPTION_B_SPIKE.md](OPTION_B_SPIKE.md) | feasibility spike for closing RT01: Argon2id compatible, no new dependency, performance and security boundaries |
| [PASSWORD_VERIFICATION_ASSESSMENT.md](PASSWORD_VERIFICATION_ASSESSMENT.md) | the options assessment requested earlier |
| [MAIL_WORKER_RUNBOOK.md](MAIL_WORKER_RUNBOOK.md) | mail worker operation and recovery |
| `../aud-01/` | staff identity details (0008), operator procedure |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | **revision 5:** plan, ordering, ownership, dependencies, blockers, deliverables |
| [MAILER_CONTRACT.md](MAILER_CONTRACT.md) | **revision 5:** mailer contract, 0011 maintenance cutover, rollback and recovery |
| [`privileges/`](privileges/README.md) | privilege collector, allow-lists per stage, staff-function verifier with source pins, negative controls (revision 6) |
| [REVISION_9.md](REVISION_9.md) | **revision 9 proposal:** mailer hard lease expiry, evidence and identities |
| [REVISION_10.md](REVISION_10.md) | **revision 10 (local):** SQL policy v4 (L-1), inert draft 0012a ([OPTION_B_0012A.md](OPTION_B_0012A.md)), 0012b gates ([OPTION_B_0012B_GATES.md](OPTION_B_0012B_GATES.md)), test-window handoff ([handoff/TEST_WINDOW_CLOSURE.md](handoff/TEST_WINDOW_CLOSURE.md)), [DEVELOPMENT_TIMELINE.md](DEVELOPMENT_TIMELINE.md) |
| [BACKEND_COMPATIBILITY.md](BACKEND_COMPATIBILITY.md) | **revision 7:** 0009 / backend (PR #64–#66) compatibility matrix |
| [REVIEW_FINDINGS.md](REVIEW_FINDINGS.md) | **revision 6:** AI cross-session review of revision 5 and the fixes |
| [CONTRACTS.md](CONTRACTS.md) | **revision 6:** privileged-function and grant contracts |
| [GO_NO_GO.md](GO_NO_GO.md) | **revision 6:** evidence-backed GO/NO-GO and remaining owner decisions |
| [`executor/`](executor/apply-candidates.ts.draft.txt) | **revision 5:** local candidate executor using `apps/api/db` migration code; SHA-256 pins |
| [TEST_RESULTS.md](TEST_RESULTS.md) | full output of `run-tests.sh` |

**Owner decisions of 2026-11-13, as applied:**

| Decision | Applied |
| --- | --- |
| Option C approved as interim for development and validation, not production; RT01 tracked | `RISK_REGISTER.md`: RT01 open, blocks production unless the owner decides otherwise |
| Option B approved for a feasibility spike; Argon2id model unchanged | `OPTION_B_SPIKE.md`; no draft, no code change |
| Supabase logging: strictly read-only review | done: one `SELECT` on settings, nothing changed, no credential values, no project reference in the report |
| One unified session-lineage implementation with the backend | 0009 is the single proposal; `BACKEND_COORDINATION.md` asks for the backend's P1 branch so the two align before any number is fixed |
| Immediate access-token invalidation after logout: `sid` claim plus database validation | 0009 `auth_session_active`; tests K15–K23 |
| The 10-second window is accepted for testing only and must never issue a token or restore authentication after logout | K01, K16, L21, L22; `RISK_REGISTER.md` G1 |

## 1. Owner decisions (2026-11-12) and how they are applied

| Decision | Applied in |
| --- | --- |
| Support may disable or re-enable **buyer and seller** accounts, with a required reason recorded in the audit log; staff accounts, roles and credentials stay outside Support's authority | 0008 `set_user_status`; tests W05–W08, W17–W18 (allowed with a reason), X07, X22–X24 and W07 (staff refused) |
| Password-reset mail worker approved: strict role isolation, secure token handling, `vb_app` never sees raw reset tokens; recovery procedures and failure-handling tests | 0009 outbox; E01–E18, L23; [MAIL_WORKER_RUNBOOK.md](MAIL_WORKER_RUNBOOK.md) |
| Database-level password verification **not approved**; assessment requested | bcrypt-in-database design withdrawn; Argon2id stays in the API; assessment: [PASSWORD_VERIFICATION_ASSESSMENT.md](PASSWORD_VERIFICATION_ASSESSMENT.md) |
| Limits accepted as initial values: 10 failed logins per 15 min, 3 reset requests per hour, 20 sessions per account; plus rate limiting, enumeration protection and tests for legitimate users | 0009; Q01–Q07, E02, E08, K09 |
| P1 logout-vs-refresh race: session lineage, atomic rotation, server-authoritative logout; coordinate with backend | 0009; K01–K14, L19–L22; [BACKEND_COORDINATION.md](BACKEND_COORDINATION.md) |

## 2. Overlap review and numbering

Before this revision there were four drafts touching the same tables (`0008a`, `0008b`, `0009a`, `0009b`), and the backend team planned its own `refresh_tokens` migration for P1. They are merged into three:

| No. | Draft | Kind | Content |
| --- | --- | --- | --- |
| **0008** | [`../aud-01/0008_staff_identity_additive.sql.draft.txt`](../aud-01/0008_staff_identity_additive.sql.draft.txt) | additive | account shape rules; staff TOTP and staff sessions; audited account functions; operator bootstrap and recovery. The password reset moved to 0009. |
| **0009** | [`0009_session_lineage_auth_hardening.sql.draft.txt`](0009_session_lineage_auth_hardening.sql.draft.txt) | additive | session lineage and atomic rotation (P1); server-authoritative logout; reuse detection; token guard (RT02/RT04); sign-in throttle; session cap; reset links only through the mail outbox (RT03) |
| — | API release (backend) | code | uses the functions; mail worker process; staff second factor |
| **0010** | [`0010_revoke_direct_auth_writes.sql.draft.txt`](0010_revoke_direct_auth_writes.sql.draft.txt) | revocation | `vb_app` may only create plain buyers and edit names on `users`, and has no direct access to `refresh_tokens` (RT01/RT03/RT05 surface removed). Shop review status, reason and featured flag, and a `verified` verification, become staff-only (rev. 5). It refuses while staff lack a second factor. |
| **0011** | [`0011_password_reset_cutover.sql.draft.txt`](0011_password_reset_cutover.sql.draft.txt) | grant | rev. 5: grants the two reset functions to `vb_app` in the mailer maintenance window; refuses until a reset mail has been delivered by the worker |
| 0012 | Option B (not drafted) | — | closes RT01, only if the owner accepts the spike |

The numbers are proposals; the backend team is asked to confirm them ([BACKEND_COORDINATION.md](BACKEND_COORDINATION.md) §6).

SHA-256 of the drafts (revision 9 proposal; forward ones are also pinned in `executor/candidates.json`):

| File | SHA-256 |
| --- | --- |
| 0008 | `633ff2090e1b3d77f14731cf2d837682937af1203d0afaf77ceb012678a87159` |
| 0009 | `a17e402fd77512c41e33f6683a399d5faace6c965a9543fdf906bebecd000493` |
| 0010 | `da5ce8feecbd138ccc9713580df6455b78f03dba44602123f1bc962eace53b16` |
| 0011 | `4f28e22683c154ea537055b1fcda6d6da2a0d4d95edde921d69e3a70fbd5e4c9` |
| 0008 reverse | `ac35d552850cf192e3cf29b0576c819adc6ce537c9531656719cc53b5125908c` |
| 0009 reverse | `9f6856ed69b9b34cff6eca3e5a0a15591a17432c673ddca62ba6616cbef1343f` |
| 0010 reverse | `301ea126f5e6cff5a41bbb854353ae96bf83f21be8739960cad59038cc7d24ad` |
| 0011 reverse | `9760bf71bef3532411d54a9d3a6a6505aae0aa077a6c6e08437258207c70a6a6` |

## 3. Status of the findings

| Finding | Severity | After 0008 + 0009 + API + 0010 |
| --- | --- | --- |
| AUD-01 role, shop, password and status writes | High | **closed** (P01–P10, X01–X24) |
| P1 logout-vs-refresh race | P1 | **closed** (L19 reproduces today's race; L20–L22 show the fix) |
| RT03 reset token generation | High | **closed**: the link exists only in the database and the mail worker (E01–E04, E15–E18, Z02) |
| RT02 free lifetimes / RT04 revived sessions / RT05 readable hashes / RT06 unlimited sessions | Medium / Low | **closed** (G01–G05, Z03–Z04, K09) |
| RT01 session creation | High | **OPEN, tracked in the risk register; Option C is interim, not for production**. Narrowed: Sessions can only be created through `issue_verified_login`, which is throttled, capped, audited for staff and refuses disabled accounts; staff power also needs TOTP. Code running as `vb_app` can still call it for a buyer or seller id. Full closure: Option B, spike done and feasible (OPTION_B_SPIKE.md); an implementation draft (now numbered 0012) awaits owner acceptance of the spike. |

## 4. Privilege model after 0010

| Object | `vb_app` (API) | `vb_mailer` (mail worker) | `vb_migrator` / operator |
| --- | --- | --- | --- |
| `users` | SELECT; INSERT (id, email, password_hash, full_name, created_at); UPDATE (full_name) | none | through migrations |
| account and seller changes | `become_seller`, `set_user_status`, `set_staff_role`, `create_staff_user`, `reset_staff_mfa`, `review_shop` (rev. 5), staff MFA and session functions (0008) | none | `bootstrap_super_admin`, `operator_issue_staff_enrollment` (owner only, `session_user` checked) |
| `refresh_tokens`, `login_sessions`, `login_throttle` | none directly; `auth_session_active`, `issue_verified_login`, `rotate_login_session`, `logout_session`, `logout_all_sessions`, `login_allowed`, `record_login_failure` | none | — |
| `shops`, `verifications` (rev. 5) | INSERT of the columns the seller route uses; no UPDATE of `status`, `status_reason`, `featured`; a verification can only be set to `submitted` | none | — |
| `password_resets`, `mail_outbox` | none directly; `request_password_reset`, `complete_password_reset` **only after 0011** | `claim_outbox`, `complete_outbox`, `fail_outbox` | — |
| `staff_mfa`, `staff_sessions` | none directly | none | — |

The new role `vb_mailer` (`LOGIN NOINHERIT`, no other rights) is created by the operator in the bootstrap roles script, like `vb_app`. 0009 refuses until it exists (M03).

## 5. Rollback strategy

- **Before 0010.** Roll back the API release only. Both drafts are additive and today's statements still work, tested after 0008 and 0009 (C01–C06, Y01–Y04).
- **Reverse drafts, applied in reverse order (0011 → 0010 → 0009 → 0008).** They are operator scripts, not forward migrations: the repository policy forbids DROP and DELETE in migrations on purpose. Each one refuses unless its migration is the latest in `schema_migrations`, and removes that history row, so the executor sees a clean prefix afterwards (RB03b). 0011 reverse revokes the reset grants. 0010 reverse re-grants the privileges, with no data change. 0009 reverse drops lineage, throttle and outbox; tokens are kept. 0008 reverse drops staff MFA and functions; accounts are kept.
  - Each reverse draft refuses the wrong order (RB00).
  - Tested locally: each reversal returns exactly to the previous schema fingerprint, down to the 0001–0007 baseline, and re-applying reproduces the same schema (RB01–RB04).
- **Preference.** As in the migration plan, a forward fix is preferred. Reverse drafts need written owner approval naming the file and its SHA-256.
- **Data loss on reversal:**
  - reversing 0008 removes staff second factors, so staff must enroll again;
  - reversing 0009 removes session lineage, pending reset links and throttle counters, so users may need to sign in again.

## 6. Logging (read-only review done 2026-11-13: see SUPABASE_LOGGING_REVIEW.md; summary of the original check list)

These functions take raw credentials as parameters:
- refresh tokens
- reset links
- staff session tokens
- TOTP codes

Expected safe values on the Supabase project:

| Setting | Expected value |
| --- | --- |
| `log_statement` | `none` or `ddl` |
| `log_min_duration_statement` | `-1`, or a value at which parameters are not logged |
| `log_parameter_max_length` | `0` |
| `log_parameter_max_length_on_error` | `0` |
| `auto_explain` | not logging parameters |
| `pgaudit.log` | not including `function` / `read` for `voxbazaar` |

Also note the Log Explorer retention. If any value differs, the functions must not be used until it is fixed.

## 7. Tests (local only)

Run `run-tests.sh` on a new empty cluster (revision 5: forward steps through the repository executor). It runs:
1. the 0001–0007 baseline with existing accounts and tokens, and its privilege allow-list;
2. 0008 → 0009 → staff enrollment → stage A cases;
3. the P1 control;
4. 0010 → stage B cases; the verifier's negative control;
5. the 0011 cutover (refused before the canary, applied after it) → stage C cases;
6. the concurrency tests;
7. the earlier evidence again;
8. the full rollback round trip (0011 → 0008), then the executor re-applies everything.

**Result of revision 9 (proposal): 339 PASS, 0 FAIL.** Full output: [TEST_RESULTS.md](TEST_RESULTS.md). Revisions 6 and 7 add M-2, M06b, PV-neg, an extended SF-neg, L02, L24–L33, K26–K30, E21, W22, W23, X27–X29; the counts below are from revision 5.

| Group | Cases | Result |
| --- | --- | --- |
| AUD-01 accounts, staff identity, forged actors, admin workflows, Support limits, seller onboarding, **shop review**, bootstrap | `../aud-01/tests` (C, O, X, W, F, B, P) | stage A 66/66, stage B 73/73 |
| Sessions, `sid` revocation (incl. K24 disable/re-enable), throttle, reset outbox and mail worker, token guard, legacy and closed paths | `tests` (K, Q, E, G, Y, Z) | stage A 59/59, B 59/59, C 2/2 |
| Executor, prechecks, cutover | M-1, M00–M09 | 11/11 |
| Privilege allow-lists per stage, including after each rollback | PV0007–PV0011 | 7/7 |
| Staff-function verifier, negative control | SF0008–SF0011, SF-neg | 5/5 |
| TOTP correctness; permission parity with `packages/shared` | T00–T03 | 4/4 |
| P1 race (today's control, then fixed); two mail workers; two Super Admins | L19, L20–L23, L01 | L19 reproduced; 5/5 |
| Earlier evidence (PR #61 probes, RT probes) | V01, V02 | 5/5 |
| Rollback round trip | RB00–RB04 | 7/7 |
