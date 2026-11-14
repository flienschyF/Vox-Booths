# Inert proposal packaging — isolated review candidate

2026-11-14. **Pending publication.** This packaging candidate builds on the independently prepared hard-expiry tree `081d311cf4ecb884d2bc66078a428c6805152891`, whose parent commit is `0c2fc049abab53fd283b45e7e2e97760b5528639`. It is not the Database Team's unavailable Revision 9 artifact. No commit, publication, migration promotion or activation is authorized here.

## Inputs and scope

`packaging-manifest.json` enumerates the exact 179 pre-existing executable-extension inputs, their original and inert paths, byte hashes, original Git modes and classifications. They comprise 171 SQL regression probes, one synthetic fixture, one read-only privilege collector, one candidate executor, two local review runners and three offline feasibility tools (173 SQL, three TypeScript, three shell files). None of those 179 is a maintained migration. All payloads are preserved byte-for-byte from the independent mailer tree, including its already-reviewed L26 expectation. No SQL policy, permission, session or mailer behavior is changed by packaging.

Each input is renamed `original-name.draft.txt` and stored with non-executable Git mode `100644`. Existing 0008-0011 SQL draft bodies, reverse drafts, candidate hashes, historical archive manifests, privilege baselines, maintained migration manifests and runtime authentication remain unchanged. Links in proposal Markdown point at inert artifacts. Historical command examples refer to their original names **only inside an explicitly prepared temporary copy**. Historical test reports remain historical; they are not validation of this candidate.

The original `scripts/security/check-sql-proposals.mjs` is unchanged. No discovery exclusion, directory exception, SQL exception or failed-exit suppression is introduced. A proposal artifact's presence or successful syntax check never authorizes execution.

## Safe preparation

After freezing the new isolated source index and independently reviewing its tree, run from repository root:

```powershell
node scripts/security/check-sql-proposals.mjs
node scripts/security/check-sql-proposals-controls.mjs
node --test scripts/security/materialize-sql-proposals.test.mjs
node scripts/security/materialize-sql-proposals.mjs --prepare-local --tree <reviewed-Git-tree>
```

Use the printed JSON `root` as the temporary repository root. No caller-supplied output path is accepted. Preparation does not install dependencies, launch scripts, open a database or send email. It creates a fresh `vb-sql-proposals-materialized-*` directory directly under the canonical system temp directory, refusing a temp parent inside any Git repository. It snapshots the exact Git tree, rejecting symlinks, submodules, case collisions, private env files, reserved paths and traversal. Every extracted file is checked against its Git blob identity before materialization. Each restored native input must match the pinned payload SHA-256 and is written exclusively without overwrite; original execution modes are restored only in that temporary copy. The inert originals remain there for comparison.

The receipt `SQL_PROPOSAL_MATERIALIZATION.json` binds the source tree and every source blob; verification rejects altered, linked or unexpected files. It is a local provenance record, **not authorization for a database target**. Preparation checks a frozen snapshot, not mutable working-tree files. Guard verification belongs to the inert source: the materialized copy intentionally contains native proposal filenames and must not be confused with a guard-compliant source tree or committed back.

Only separately approved local commands may run in that copy. Existing shell executor/runner payloads are unchanged and retain their Unix-socket/disposable-target checks; they do not gain Windows support or hosted authorization. Do not run Option B feasibility scripts merely because they were materialized. The existing hard-expiry PostgreSQL17 harness now requires a valid materialization receipt before creating its own fresh cluster. It never adopts a pre-existing database, uses a new loopback port and synthetic users, applies maintained 0001-0007 and candidate 0008-0010, and checks restricted roles. 0011 is not applied; its canary and hosted acceptance remain outside this task.

From `<temporary-root>/apps/api`, for the approved focused test only:

```powershell
bun --no-env-file test/independent-mailer-expiry.integration.ts --run-local
bun --no-env-file <temporary-root>/docs/database/proposals/auth/executor/apply-candidates.ts --check
```

The latter is an offline pin/policy check; do not replace `--check` with an apply ID. The PostgreSQL test verifies maintained local PG17.11-5 binary hashes and its newly created database identity before writes; the cluster is stopped by that harness. It records RT01 separately as FAIL and does not claim session security acceptance. No mail worker is activated. All three payment flags remain false.

## Integrity, rollback and review limits

Verify `git diff --find-renames=100% <prior-tree>` and every mapping hash/mode; no payload rewrite should appear. The 0009 SQL SHA remains `d44a048ae8cfa936b9de3eaaf3e4e6c78119e40ed30ac4193bf5ed9bce9916d5`. A later payload change requires its own reviewed hash update, never automatic repinning to pass a test.

Rollback is source-only: leave this isolated candidate unused. Reverting packaging in a published branch would restore the archive-guard violation; no database rollback is needed or authorized. Leave temporary evidence in place until reviewed; any later removal must target only its verified owned directory, with no running services. This tool performs no recursive cleanup.

Independent review must assess the materializer, path/mode/hash checks and tests before any publication. CI is unchanged; adding mandatory source-only guard/control steps is a separate release decision. Existing RT01/R10, API compatibility, mailer/provider idempotency, canary, hosted acceptance and activation approvals remain blockers. A passing packaging gate is not integration or deployment acceptance.
