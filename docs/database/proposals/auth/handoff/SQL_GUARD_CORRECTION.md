# `check-sql-proposals.mjs`: failure, cause and correction (revision 10)

Date: 2026-11-16. Owner request (10:01): "investigate the failing check-sql-proposals guard without weakening or bypassing it."

## 1. Result before and after

| | Command (repository root) | Result |
| --- | --- | --- |
| **Original** (revision 10 before the correction; same on revision 8 `4dcbb88e…`) | `node scripts/security/check-sql-proposals.mjs` | **exit 1**: `Executable drafts found in the documentation-only proposal directory: aud-01/phase2/probes.sql, aud-01/tests/00_existing_users.sql, …` (182 files) |
| **Corrected** (revision 10) | the same | **exit 0**: `SQL proposal guard passed: 4 unchanged documentation archives; no executable drafts or execution-entry references.` |

**What was not changed:** the guard `scripts/security/check-sql-proposals.mjs` (SHA-256 `a497beb014ea6a41109ba58b46e83fa7782c6a351f91b4cbd4b3c42cfbe82270`, unchanged since the base commit), `archive-manifest.json`, `docs/database/proposals/README.md`, `package.json` scripts, `apps/api/db/migrate.ts` and the CI workflow. The guard's two later checks were also exercised once the first one passed: the archive hashes are unchanged, and no execution entry point references a proposal.

## 2. When and why it started failing

| Commit (local history) | Guard |
| --- | --- |
| base, PR #61 audit and fixes | pass |
| **AUD-01 revision 1 (first PR #62 commit, 2026-11-12)** | **fail (52 files)** |
| revision 2 → revision 8 (frozen) → revision 10 before correction | fail (82 → 180 → 182 files) |

**Cause.** From AUD-01 revision 1 on, the database team stored its **test tooling** under `docs/database/proposals/` with real extensions:
- the runners (`*.sh`);
- the SQL cases and probes (`*.sql`);
- the candidate executor and spike (`*.ts`).

The guard defines that directory as documentation-only and refuses any file with an executable extension. The candidate **migrations** were always `.sql.draft.txt` and were never part of the failure.

**Why it went unnoticed.** CI (`.github/workflows/ci.yml`) runs typecheck, test and build, but not this guard. It is a local check in `docs/collaboration/development-workflow.md`, and the database team did not run it before its commits. **This is a process miss by the database team**, with no runtime impact: no entry point referenced the files.

## 3. Correction (the repository's own convention, not a bypass)

The repository already prescribes how executable material lives in that folder.
- `docs/database/proposals/README.md` and `r2/PLAN.md`: "All executable drafts are stored as `.draft.txt` … Copy them into a fresh temporary folder with their real extensions and run them there; never run them inside the repository."
- The backend team did the same with `CONNECT_ONBOARDING_OPERATIONS.sql.draft.txt`.

Revision 10 applies that convention:

| Step | Detail |
| --- | --- |
| Rename | every one of the 182 tooling files `X` → `X.draft.txt` (`git mv`, content unchanged, executable bit removed). Candidate migration drafts (`NNNN*_….sql.draft.txt`) are untouched, so their SHA-256 pins in `candidates.json` still match |
| Links | 10 Markdown links in 8 files updated to the new names |
| Round-trip proof | materialized into a temporary copy (procedure below): all 182 files are **byte-identical** to before (SHA-256 list compared, 0 differences); the executor's offline `--check` passes for both lists (4 and 5 candidates); policy unit tests 144 pass. **No database was started** |

**Why this is not weakening.** The guard is unchanged and still refuses any real `.sql`, `.sh` or `.ts` file in the folder. The files can no longer be run in place, by accident or by tooling discovery: running them takes the deliberate materialization step, as for R2.

## 4. Materialization procedure (only for an explicitly approved, environment-specific run)

Run from the repository root (bash). It makes a temporary copy of the committed tree and restores the tooling names only there. Numbered migration drafts keep `.draft.txt`.

```bash
RUN=$(mktemp -d "${TMPDIR:-/tmp}/vbx-run-XXXXXX")
git archive HEAD | tar -x -C "$RUN"
( cd "$RUN/docs/database/proposals" && find auth aud-01 refresh-tokens -name '*.draft.txt' ! -name '[0-9][0-9][0-9][0-9]*' \
    -exec sh -c 'for f; do mv "$f" "${f%.draft.txt}"; done' sh {} + )
ln -s "$PWD/node_modules" "$RUN/node_modules"; ln -s "$PWD/apps/api/node_modules" "$RUN/apps/api/node_modules"
# offline only (no database):
( cd "$RUN/apps/api" && bun ../../docs/database/proposals/auth/executor/apply-candidates.ts --check )
# an approved run would continue here, e.g. bash "$RUN/docs/database/proposals/auth/run-tests.sh" with its PG* variables
rm -rf "$RUN"
```

## 5. Effect on other teams

| Team | Effect |
| --- | --- |
| Backend (PR #67) | its fixture `pr62-auth.json` and `session-fixture.ts` read the candidate drafts (`*.sql.draft.txt`), which are unchanged. Its document `AUTH_R5_API_COMPATIBILITY.md` cites `bun docs/database/proposals/auth/executor/apply-candidates.ts --check` for revision 5; after revision 10 that command needs the materialized copy (§4). **Doc-only change for the backend; no test breaks.** The same document lists `node scripts/security/check-sql-proposals.mjs` as a reproducible command: it would have **failed** on any branch containing PR #62 up to revision 9, and it passes with revision 10 |
| Security | the guard result in a combined branch is now green; no guard change to review |
