# Auth migrations 0008–0011: implementation plan, dependencies, blockers and deliverables

Revision 5, 2026-11-13. Answer to the owner's coordination request of 2026-11-13 (items 1–5) and the follow-up after the PR #65/#66 review (priorities 1–5).

**Scope.** Preparation only, on disposable local clusters. Nothing here applies a hosted migration, merges a PR, or changes a production service. Integration stays **NO-GO** until RT01, database readiness and the mandatory security gates are resolved.

## 0a. Revision 7 (2026-11-14): one session model with the backend; mailer fencing under concurrency

- **Backend source.** PR #64–#66 (bundle SHA-256 `51ecd2ee…3657`; #66 = `75eff89`), reviewed read-only.
  - 0009 now uses the backend's function names where its code calls them: `issue_verified_login`, `auth_session_active`, `staff_token_bound`.
  - The amendment's integrity rules are folded in: owner and successor FKs, immutable sessions, revocation on password change, lock order account → session → token.
  - The cutover's forced sign-in happens at 0010.
  - Matrix, the PR #67 cross-check (revision 8) and the remaining backend changes: [BACKEND_COMPATIBILITY.md](BACKEND_COMPATIBILITY.md). Revision 8 adds `session_for_refresh`, so one sign-in call change plus the seller and staff adapters remain.
- **Numbers.** No numbering conflict: the backend added no migration (identical manifest). 0008–0011 stay with the database team; Option B stays reserved as 0012.
- **PR #67 (backend tested revision 5 on PG17: 8 PASS / 2 FAIL).**
  - **MAILER_STALE_ACK_ACCEPTED** was already closed in revision 6 by claim-generation tokens. Revision 7 adds concurrency regressions L24–L28 (reclaim during an ack, lost ack, expired claim, duplicate acks, stale failure reports).
  - **RT01** remains a correct FAIL by design (Option C). Closing it needs the Option B approval (0012).
- **Results:**
  - `run-tests.sh`: **334 PASS, 0 FAIL** (revision 8).
  - `bun run test:offline`: **664 pass**.

## 0. Revision 6 (2026-11-14): AI cross-session review and fixes

- **AI cross-session review.** An AI cross-session reviewer that had not written the code reported 15 findings (2 High, 4 Medium). The database team re-checked every reproduced finding. 12 are fixed with a regression test, F14 is corrected in the documentation, F13 moved to AUD-01b phase 2 and the payments track, and F5 is mitigated, with the PG17 run still open. Details: [REVIEW_FINDINGS.md](REVIEW_FINDINGS.md).
- **New in this revision:**
  - Function and grant contracts in one place: [CONTRACTS.md](CONTRACTS.md).
  - AUD-01b phase 2 scope and priority: [`../aud-01/phase2/PLAN.md`](../aud-01/phase2/PLAN.md), with probes that show the remaining direct writes.
  - Option B library comparison: [OPTION_B_SPIKE.md](OPTION_B_SPIKE.md) §6.
  - GO/NO-GO and remaining owner decisions: [GO_NO_GO.md](GO_NO_GO.md).
- **Results:**
  - `run-tests.sh`: **320 PASS, 0 FAIL**.
  - `bun run test:offline`: **664 pass, 0 fail**.
- **Done in revision 7:** the backend compatibility matrix for 0009 (B1).

## 1. What changed in revision 5

| Owner item | Result | Evidence (run-tests.sh, see TEST_RESULTS.md) |
| --- | --- | --- |
| 1. Turn the 0008–0010 drafts into **executable** migrations, including the session-revocation amendment; keep ownership and ordering consistent | The drafts are now **candidate migrations** that pass the repository's own SQL policy and are applied by the **real executor** (`executeMigrations` + `migrationDriver` from `apps/api/db`). They are pinned by SHA-256 in `executor/candidates.json`, and are **not** in `apps/api/db/migrations/manifest.json` yet. Session-revocation amendment: every way an account loses access revokes its `login_sessions` row (new: disabling, including today's direct UPDATE, through a trigger); re-enabling never revives an old session. | M-1, M00–M09, K15–K24, RB00–RB04 |
| 2. Privileged functions authorize through an **MFA-verified staff session**, never a caller-supplied actor id | Staff role changes, user status, MFA resets, staff creation and (new) **shop review / seller approval** all start with `staff_actor(p_session_token, '<permission>')`. A catalog **verifier** checks this for every function `vb_app` can execute, with a negative control. | SF0008–SF0011, SF-neg, X01–X26, W19–W21 |
| 3. Finalize the privilege allow-list; verify column-level permissions; provide a complete baseline and collector | `privileges/collect.sql` (read-only collector; revision 6 also covers grant options, every grantee, triggers, policies, function bodies, role settings, parameter ACLs and publications) and one reviewed **baseline per stage**. Every stage, and every rollback step, is compared line by line. | PV0007–PV0011 |
| 4. Revoke `vb_app` EXECUTE on `request_password_reset` while reset delivery is unavailable | 0009 no longer grants the reset functions. New **0011 cutover** grants them only after the mail worker has delivered a canary. | E00, E19 (denied before 0011), M07–M08, E01/E09 (stage C) |
| 5. Deployment safety: dependency checks, rollback, acceptance tests in an isolated disposable PostgreSQL | Each candidate starts with a **precheck function** (refuses with `VBX_PREREQUISITE`, and the executor then records nothing). The reverse drafts check that their migration is the **latest** in history and remove its history row. Mailer contract and maintenance cutover with rollback and recovery: [MAILER_CONTRACT.md](MAILER_CONTRACT.md). | M00, M01, M03, M05, M07, RB00–RB04 |

## 2. Ordering and ownership

| No. | File (candidate) | Owner of the content | Kind | Applied when | Depends on |
| --- | --- | --- | --- | --- | --- |
| 0008 | `../aud-01/0008_staff_identity_additive.sql.draft.txt` | database team | additive | any time after approval | pgcrypto in schema `extensions`, usable by `vb_owner` (checked) |
| 0009 | `0009_session_lineage_auth_hardening.sql.draft.txt` | database team, **contract co-owned with backend** | additive | after 0008 | 0008; role `vb_mailer` created by the operator (checked) |
| — | API release (feature-flagged) | backend team | code | after 0009 | the function contract in BACKEND_COORDINATION.md |
| — | mail worker with its own `vb_mailer` login | backend team (code), operator (credential) | process | after 0009 | MAILER_CONTRACT.md |
| 0010 | `0010_revoke_direct_auth_writes.sql.draft.txt` | database team | revocation | after the API release is live and every active staff member has confirmed TOTP | 0009; at least one active Super Admin with TOTP; no active staff without TOTP (checked) |
| 0011 | `0011_password_reset_cutover.sql.draft.txt` | database team | grant | in the mailer maintenance window | 0010; `vb_mailer` can claim; a reset mail delivered in the last 24 h (checked) |
| 0012 | Option B (not drafted) | database + backend | additive, then revocation | only if the owner accepts the spike | closes RT01 |

**Rules that keep the numbers consistent.**
- One sequence for the whole repository. The executor refuses gaps and any history that is not an exact prefix with matching checksums, so no other branch may take 0008–0011 while these are open. The backend's P1 work is part of 0009 (one unified session-lineage implementation), not a separate migration.
- A candidate becomes a real migration in **one final commit**: copy the file to `apps/api/db/migrations/<name>.sql`, add it to `manifest.json` with the SHA-256 from `candidates.json`, and update the test `loadMigrations().toHaveLength(7)`. This happens only after owner approval of the PR and backend alignment. Until then nothing changes for `pnpm db:migrate`.
- **The SQL policy (`apps/api/db/migration-sql-policy.ts`), revision 6 = policy v3.**
  - **Correction:** the AI cross-session review showed that the v2 claim "SET ROLE, set_config, RESET, DELETE FROM stay refused" was **false**. Several gaps were older than v2 (REVIEW_FINDINGS.md F4).
  - **Top-level statements are now an allow-list:** `CREATE TABLE/INDEX/UNIQUE INDEX/TRIGGER/CONSTRAINT TRIGGER/FUNCTION`, `ALTER TABLE` (no `DISABLE`, no `OWNER`), `ALTER DEFAULT PRIVILEGES`, object `GRANT`/`REVOKE` (never role membership), `INSERT`, `UPDATE`, `SELECT`.
  - **Refused everywhere,** even when quoted: `set_config`, `*_to_xml`, `dblink`, large-object and file functions, `pg_settings`.
  - **Refused as keywords:** `DO`, `DROP`, `TRUNCATE`, `MERGE`, `ROUTINE`, `RESET`, `COPY`, `EXECUTE` (except in GRANT/REVOKE and `EXECUTE FUNCTION` in a trigger), `DELETE FROM`.
  - **Inside function bodies,** no DDL or privilege statement, and `SET` only directly after `UPDATE name [alias]`.
  - **Tests:** 89 cases in `test/migration-policy.test.ts`. All of 0001–0007 still pass.

## 3. How the executor proves it (local)

`executor/apply-candidates.ts` imports `loadMigrations`, `assertMigrationPolicy`, `executeMigrations` and `migrationDriver` from `apps/api/db` unchanged, adds the pinned candidates after 0001–0007, and connects as `vb_migrator` over a **Unix socket only** (it refuses TCP and never reads `DATABASE_URL`). So each candidate is applied exactly as production would apply it:
- advisory lock;
- `initialize()` role and privilege checks;
- one transaction per migration, run as `vb_owner`;
- `lock_timeout` 5 s and `statement_timeout` 60 s;
- checksum recorded in `schema_migrations`.

One difference from Supabase is deliberate: the disposable cluster revokes `TEMPORARY` from `PUBLIC`, because the executor's strict local policy refuses a runtime role with TEMP. The hosted TEMP exception is a separate pending approval in `apps/api/db/hosted-trust-policy.ts` (unchanged).

## 4. Dependencies and blockers

| # | Item | Needed for | Owner | Status |
| --- | --- | --- | --- | --- |
| B1 | Backend P1 / session-revocation work (PR #65/#66): branch name or ZIP, field names, any planned migration number | final alignment of the 0009 contract and numbering | backend | **open**: the database team still has no read access. If PR #65/#66 already define a lineage model or a migration file, 0009 is renamed or adjusted to it, never added next to it. |
| B2 | Answers to BACKEND_COORDINATION.md §6 (unauthenticated routes, two-tab refresh, mail provider and retries, Option B review) | API release | backend | open |
| B3 | API release using the functions (login, refresh, logout, `sid` check, admin account changes, **shop review**, become seller), behind a flag | 0010 | backend | not started |
| B4 | Mail worker implementation and provider | 0011 | backend + owner | not started; today no reset mail is delivered |
| B5 | `vb_mailer` role and credential; pgcrypto usable by `vb_owner` on the target | 0008, 0009 | operator, written approval | not done |
| B6 | RT01 closure decision (Option B → 0012, or another approved closure) | production launch | owner | open; blocks production |
| B7 | Logging settings L1/L2 (recommended `0`) | before production | owner (config approval) | open; covered by R1–R2 meanwhile |
| B8 | Hosted TEMP exception and hosted executor approval | any hosted run | owner | open (unchanged) |
| B9 | Staff actions still written directly by `vb_app`: product moderation, reports, reviews, refunds, categories, settings | phase 2 of AUD-01 | database + backend | listed in RISK_REGISTER.md (AUD-01b); not in 0008–0011 |

## 5. Deliverables in this PR (#62, revision 5)

| Path | Content |
| --- | --- |
| `apps/api/db/migration-sql-policy.ts`, `apps/api/test/migration-policy.test.ts` | policy v2 plus 26 regression tests |
| `../aud-01/0008_*.sql.draft.txt`, `0009_*`, `0010_*`, `0011_*` and their `.down` drafts | candidate migrations, accepted by the repository policy; operator reverse scripts |
| `executor/apply-candidates.ts`, `executor/candidates.json` | local candidate executor using the real migration code; SHA-256 pins |
| `privileges/collect.sql`, `privileges/baseline-0007…0011.txt`, `privileges/diff-0007-to-0011.txt` | privilege collector, reviewed allow-lists per stage, and the full change from 0007 to 0011 |
| `privileges/verify-staff-functions.sql` | privileged-function authorization verifier |
| `MAILER_CONTRACT.md` | secure mailer contract, maintenance cutover, rollback and recovery |
| `run-tests.sh`, `tests/`, `../aud-01/tests/` | integrated acceptance suite (new: M-1, M07–M09, PV, SF, E00, E19, K24, W19–W21, X25–X26, C07, P11–P14) |
| `TEST_RESULTS.md` | full output of the run |

**Not included, on purpose:** no file in `apps/api/db/migrations/`, no change to `manifest.json`, no API route changes, no hosted command of any kind.

## 6. Proposed next steps (each needs the owner's go-ahead)

1. AI cross-session review of this revision (SQL, policy v2, verifier, allow-lists).
2. The backend shares B1. We align 0009 and confirm the numbers together, then the backend builds the API release (B3) and the mail worker (B4) against the contract.
3. Joint integration test on a disposable cluster: the API branch plus the candidates through the executor.
4. With written approval: the final commit that moves 0008–0011 into `migrations/` and `manifest.json`.
5. Hosted steps only after RT01, database readiness and the security gates are resolved, each with its own written approval naming the environment, the file and its SHA-256.
