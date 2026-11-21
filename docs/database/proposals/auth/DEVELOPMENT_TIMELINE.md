# Database team: development timeline (PR #62 line of work)

Updated: 2026-11-16 (UTC+8), revision 10 (local). Owner requests of 2026-11-16 09:41 and 10:01: record the actual AI model, the work status, the candidate tree and the evidence paths.

## AI tool and model (disclosure)

| Item | Value |
| --- | --- |
| Tool | **Claude** by Anthropic, used as an agent in an Anthropic-hosted cloud workspace whose harness is built on **Claude Code** |
| Model | **Claude Opus 5.5, model id `claude-opus-5-5`**. This is the configured model and the model the runtime reports as serving this session. The harness can fall back to another model for an individual turn, and the AI cannot observe that from inside the session |
| Session | the `Claude-Session:` trailer in every commit message of this line of work |
| Commit attribution | the database team member applies each patch and commits under their own identity (`--reset-author`). Every commit keeps the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` |
| **AI cross-session review** (earlier wording: "independent review") | done by **separate AI sub-agents of the same model**, started without the authoring context, which ran the suites themselves. This is **not independent human verification**, and not a different vendor's model. The external checks are the owner's and the backend team's PG17 runs |
| Human role | the database team relays the owner's decisions, applies the patches on their workstation, pushes, and posts the PR texts. Every decision about scope, approval or hosted steps is the owner's |
| Limits the AI worked under | no GitHub access to the private repository (patches only); no hosted migration, grant, merge or deployment; no credentials or project references in chat or Git |
| Secret checks done so far | a **manual pattern search** before each commit (project-reference, key, connection-string, private-path and private-email patterns). The repository's automated scanner (`scripts/security/scan-secrets.mjs` with Gitleaks) has **not** been run: Gitleaks is not installed in this workspace and package downloads are disabled. Manual inspection does not substitute for it (owner, 2026-11-16) |

## Timeline

Dates are commit dates (UTC+8). Trees are `git rev-parse <commit>^{tree}`. The commit hashes on GitHub differ (the patches are re-authored), so **trees are the identity to check**.

| Date | Revision | Content | Tree | Status |
| --- | --- | --- | --- | --- |
| 11-12 | AUD-01 r1 | user-privilege remediation proposal. **First commit that made `check-sql-proposals.mjs` fail** (executable test files in the proposals folder; found 2026-11-16) | — | superseded |
| 11-12 | r2–r3 | refresh-token review, owner decisions, integrated auth plan | — | superseded |
| 11-13 | r4–r5 | consolidated design, Option B spike, executable candidates 0008–0011 through the repository executor | — | superseded |
| 11-14 | r6 | first AI cross-session review (15 findings) fixed; contracts; AUD-01b plan; GO/NO-GO | — | superseded |
| 11-14 | r7 | one session model with backend PR #64–#66; mailer fencing tests | — | superseded |
| 11-14 | **r8** | PR #67 cross-check, `session_for_refresh` | `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549` | **pushed, frozen** (test window open). Owner PG17: 16 PASS / 2 FAIL (RT01, mailer hard expiry) / 3 BLOCKED / 1 NOT RUN |
| 11-14 | r9 proposal | mailer hard lease expiry (0009 outbox bodies only) | `6b035ebef8895b79aa371af57ae7ab5c0a9f879d` | local patch, **not pushed** |
| 11-16 | r8 handoff docs | R8 final review, Option B analysis, 0011 validation, backend handoff contract | `47c9739dce960df4a73854e80cf0704fc40f7dd7` | local patch, **not pushed** |
| 11-16 | **r10** | policy v4 (L-1) and its schema-grant follow-up; inert 0012a draft; 0012b gates; SQL guard correction (tooling packaged as `.draft.txt`); PG17.11 validation pack; review relabelling; readiness report | given in `handoff/READINESS_REPORT.md` and the package `MANIFEST.txt` (a file cannot contain the hash of the tree it is in) | local, **not pushed**, not authorized for publication |

## Work status (2026-11-16)

| Item | Status |
| --- | --- |
| Revision 8 test window | **open**; frozen source untouched |
| RT01 / R10 | **HIGH / OPEN**; must be resolved before production. 0012a is an inert draft, outside `candidates.json` and the manifest. 0012b is not drafted and not authorized |
| Order | 0011 → 0012 kept (owner, 2026-11-16) |
| SQL execution | **none since the owner's 10:01 decision**. The earlier local PG16 runs are recorded in [`EXECUTION_RECORD_0012A.md`](EXECUTION_RECORD_0012A.md) as historical evidence only |
| L-1 | policy v4, plus one more refusal (GRANT on the schema other than USAGE). 144 unit cases; frozen revision 8 cases (89) and base cases (31) still pass. Awaiting owner acceptance |
| `check-sql-proposals.mjs` | failed since AUD-01 r1. Corrected in r10 **without changing the guard**: it now passes ([`handoff/SQL_GUARD_CORRECTION.md`](handoff/SQL_GUARD_CORRECTION.md)) |
| PostgreSQL 17.11 | **not run**: not installed here, and execution is not authorized. Validation pack prepared ([`handoff/PG17_VALIDATION.md`](handoff/PG17_VALIDATION.md)) |
| Automated secret scan | **not run** (scanner not available); pending |
| Integration, deployment | **NO-GO** |
| Hosted Supabase | two existing projects preserved; nothing applied, granted or created |

## Evidence paths

| Evidence | Path |
| --- | --- |
| Candidates 0008–0011, pins | `docs/database/proposals/aud-01/0008_*.sql.draft.txt`, `docs/database/proposals/auth/0009–0011_*.sql.draft.txt`, `docs/database/proposals/auth/executor/candidates.json` |
| Inert 0012a | `docs/database/proposals/auth/0012a_credential_verifier{,.down}.sql.draft.txt`, `executor/candidates-0012a-draft.json` |
| Test tooling (text; run only from a temporary copy) | `docs/database/proposals/auth/{run-tests,run-tests-0012a}.sh.draft.txt`, `auth/tests/*.sql.draft.txt`, `auth/privileges/*.sql.draft.txt`, `auth/executor/apply-candidates.ts.draft.txt`, `aud-01/tests/*.sql.draft.txt` |
| Privilege allow-lists and pins | `docs/database/proposals/auth/privileges/baseline-*.txt`, `reviewed-functions-*.txt` |
| Test outputs | `docs/database/proposals/auth/TEST_RESULTS.md` (current; r8 and r9 versions in Git history) |
| Policy and its tests | `apps/api/db/migration-sql-policy.ts`, `apps/api/test/migration-policy.test.ts` |
| Owner's hosted PG17 results, executor logs, target-review evidence | the database team's **private evidence store, outside Git** (owner instruction) |
| Unpublished patches and PR texts | ZIP packages delivered to the database team; SHA-256 values in `handoff/READINESS_REPORT.md` |
| GitHub links | to be added after publication is authorized |
