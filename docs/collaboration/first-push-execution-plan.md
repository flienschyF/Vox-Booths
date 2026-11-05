# VoxBazaar exact first-push execution plan

Prepared 5 November 2026. **PLAN ONLY — nothing staged, committed, pushed, merged, switched, reset or deleted.** Publication security is READY; every mutation below still needs the indicated owner approval.

## Verified starting state

- Active checkout: `C:\PROJECT VBAZAAR\voxbazaar` on `feature/ui-ux-redesign` at `33ace43bf957d9eb081e60037fbdc34e2cddd744`. It has 14 modified tracked files and 52 untracked files before these two plan artifacts: 66 paths, none staged. The plan and manifest add two documentation paths, so all 68 current candidates are assigned below.
- `C:\PROJECT VBAZAAR\voxbazaar-backend-security-p0` is clean at `c507087d10738ec1d851e041f942cbbcb8945680`; `C:\PROJECT VBAZAAR\voxbazaar-integration` is clean at `c7131583a528510a7117cd280142a8870f45eb4c`. Neither contains uncommitted application work to copy.
- Successful read-only checks: `gh auth status` for `flienschyF`; `gh repo view` confirms `flienschyF/VoxBazaar` is private; `git ls-remote --symref origin HEAD refs/heads/* refs/tags/*` returned no refs. The repository is empty and its default branch is not yet initialized.
- HTTPS fetch/push origin: `https://github.com/flienschyF/VoxBazaar.git`. No remote or authentication configuration was changed. The sandbox initially blocked network access; the approved read-only retry verified these results.

| Original branch | Exact tip to preserve/push | Reachable commits |
| --- | --- | ---: |
| `feature/foundation` | `d06776fbc69d7ef65cf7bf4f2b1d48b58aeab8fe` | 2 |
| `feature/ui-ux-redesign` | `33ace43bf957d9eb081e60037fbdc34e2cddd744` | 11 |
| `fix/backend-security-p0` | `c507087d10738ec1d851e041f942cbbcb8945680` | 9 |
| `integration/ui-backend-security` | `c7131583a528510a7117cd280142a8870f45eb4c` | 25 |
| `main` | `bd6802d84f755d969821fb9bcd23d2eb543cc848` | 1 |

All five tips are ancestors of integration. Its 25 distinct original commits include all UI and backend history and two merge commits. Counts in the table overlap; do not sum them. There are 14 integration commits beyond the UI tip and 16 beyond the backend-security tip. Changes across 83 paths distinguish integrated source from the UI tip.

## Destination branches and worktree isolation

Use two new, explicitly approved branches in two additional isolated worktrees. During approved execution, preserve the original three worktree associations, application files and five branch tips; leave their existing dirty work in place. Preparing this plan changed only the two named publication-documentation clarifications and added its two artifacts in the active checkout. The proposed paths and branch names do not currently exist. Creating outside-workspace checkouts may require the tool filesystem approval in addition to this plan approval.

| New branch | Base | New worktree | Contents |
| --- | --- | --- | --- |
| `chore/github-bootstrap` | `c7131583a528510a7117cd280142a8870f45eb4c` (integration) | `C:\PROJECT VBAZAAR\voxbazaar-publish-bootstrap` | C1 -> C2 -> C3; integrated application source plus ignores, audit tools, R2 and team setup. No application-file replacement. |
| `security/ui-prepush-hardening` | `33ace43bf957d9eb081e60037fbdc34e2cddd744` (UI) | `C:\PROJECT VBAZAAR\voxbazaar-ui-prepush-hardening` | C5 -> C6 -> C4; exact tested active-UI API changes, retained separately for architecture-aware reconciliation. |

The bootstrap branch is the safest candidate for the first main PR because it already contains every original branch-reachable commit. Putting the current UI API files directly onto integration would replace parts of its dedicated runtime/migrator, generated seed, durable payment and security architecture. The UI snapshot makes every pending application path publishable without doing that. `apps/api/src/routes/auth.ts` already matches integration byte-for-byte; its UI-lineage commit preserves the dirty UI change and must not be counted as a new missing integration feature. Other overlapping files require semantic reconciliation.

Future creation commands, only after approval:

```powershell
git worktree add -b chore/github-bootstrap "C:\PROJECT VBAZAAR\voxbazaar-publish-bootstrap" c7131583a528510a7117cd280142a8870f45eb4c
git worktree add -b security/ui-prepush-hardening "C:\PROJECT VBAZAAR\voxbazaar-ui-prepush-hardening" 33ace43bf957d9eb081e60037fbdc34e2cddd744
```

Copy only the manifest-listed files assigned to each destination. Before each copy, prove the target is the new clean checkout and a tracked target still matches its chosen base; refuse unexpected files/changes. Never copy whole directories, `.git`, private environment files, private credential stores, dependencies, uploads or generated clusters/build output. Stage only the per-commit literal path list in the destination checkout. Do not stage or restore anything in the original dirty checkout.

The application snapshot inherits its historical base ignore policy, so keep it credential-free and use it only for review/porting. Fresh development should start from the reviewed main/bootstrap successor with C1 ignore hardening. No existing branch is rewritten merely to backfill ignore rules.

## Exact logical commit groups

This exact path assignment supersedes earlier logical-commit sketches in readiness reports. Those reports remain audit background; this plan and its manifest define the proposed execution.

No path appears in two groups. `docs/collaboration/first-push-commit-manifest.json` records the same explicit lists and source SHA-256 values; it is not a staging script. New commit hashes are computed only when approved commits are created. Use the owner own GitHub-associated verified commit email, normal current timestamps and configured identity, with no author/date overrides or invented coauthors. Check identity before the first new commit.

### C1 — chore(security): harden credential ignores and add source auditing

Destination: `chore/github-bootstrap`. Exact paths (2):

```text
.gitignore
scripts/security/scan-secrets.mjs
```

### C2 — docs(database): publish reviewed R2 drafts with execution guards

Destination: `chore/github-bootstrap`. Exact paths (13):

```text
docs/database/proposals/README.md
docs/database/proposals/archive-manifest.json
docs/database/proposals/r2/0001_init.sql.draft.txt
docs/database/proposals/r2/0001_init.sql.proposal.txt
docs/database/proposals/r2/0002_security.sql.draft.txt
docs/database/proposals/r2/0002_security.sql.proposal.txt
docs/database/proposals/r2/PLAN.md
docs/database/proposals/r2/rollback.sql.draft.txt
docs/database/proposals/r2/rollback.sql.proposal.txt
docs/database/proposals/r2/tests/verify-r2.ts.draft.txt
docs/database/proposals/r2/tools/reset-local-test-db.ts.draft.txt
docs/database/proposals/voxbazaar-database-r1.sql.proposal.txt
scripts/security/check-sql-proposals.mjs
```

Current R2 drafts and superseded archives stay inert with their existing suffixes; all nine R2 file hashes are preserved. No SQL execution is authorized. The guard is grouped with its required archive manifest/drafts so it has its expected inputs.

### C3 — docs(collaboration): prepare team workflow and publication evidence

Destination: `chore/github-bootstrap`. Exact paths (32):

```text
.github/ISSUE_TEMPLATE/bug_report.yml
.github/ISSUE_TEMPLATE/config.yml
.github/ISSUE_TEMPLATE/enhancement.yml
.github/ISSUE_TEMPLATE/task.yml
.github/PULL_REQUEST_TEMPLATE.md
CONTRIBUTING.md
SECURITY.md
docs/collaboration/contribution-baseline.json
docs/collaboration/credential-rotation-checklist.md
docs/collaboration/development-workflow.md
docs/collaboration/evidence/credential-review.json
docs/collaboration/evidence/first-push-decision.json
docs/collaboration/evidence/local-environment-verification.json
docs/collaboration/evidence/owner-credential-clarification.json
docs/collaboration/evidence/pdf-review.json
docs/collaboration/evidence/preparation-checks.json
docs/collaboration/evidence/preservation-check.json
docs/collaboration/evidence/production-credential-guards.json
docs/collaboration/evidence/production-hardening.json
docs/collaboration/evidence/r2-final-review.json
docs/collaboration/evidence/r2-independent-tests.json
docs/collaboration/evidence/secret-scan-summary.json
docs/collaboration/evidence/tools.json
docs/collaboration/first-push-commit-manifest.json
docs/collaboration/first-push-execution-plan.md
docs/collaboration/first-push-readiness-report.md
docs/collaboration/github-readiness-report.md
docs/collaboration/gitignore-additions.proposed.txt
docs/collaboration/issue-drafts.md
docs/collaboration/labels.proposed.json
docs/collaboration/main-protection.proposed.json
docs/collaboration/repository-settings.proposed.json
```

Historical reports remain labeled historical; the development workflow now points to the current READY decision and nonblocking owner follow-ups. Settings/labels/issues/Project files are proposals and do not authorize remote activation. The new plan/manifest are included here.

### C4 — fix(api): reject unsafe credentials and guard local database tools

Destination: `security/ui-prepush-hardening`. Exact paths (18):

```text
.github/workflows/ci.yml
apps/api/.env.example
apps/api/README.md
apps/api/db/local-write-safety.ts
apps/api/db/migrate.ts
apps/api/db/seed.ts
apps/api/package.json
apps/api/scripts/verify-database.ts
apps/api/src/lib/database-tls.ts
apps/api/src/lib/db.ts
apps/api/src/lib/env.ts
apps/api/src/lib/security-config.ts
apps/api/test/api.test.ts
apps/api/test/database-tls.test.ts
apps/api/test/local-write-safety.test.ts
apps/api/test/production-security.test.ts
apps/api/test/run-isolated-api.ts
turbo.json
```

This group retains the full coherent JWT/TLS/local-write/reset/test/verifier change, including its local examples, CI flags and Turbo pass-through. C5/C6 precede it on this branch so Windows uploads and existing type fixes are present for final API validation. Do not transplant these complete files over integrated API counterparts.

### C5 — fix(api): normalize Windows upload paths

Destination: `security/ui-prepush-hardening`. Exact paths (1):

```text
apps/api/src/lib/services.ts
```

### C6 — fix(api): type registration and product validation intermediates

Destination: `security/ui-prepush-hardening`. Exact paths (2):

```text
apps/api/src/routes/auth.ts
apps/api/src/routes/seller.ts
```

## Pre-commit and pre-push verification

1. Compare the original five tips, worktree layout and baseline contribution metadata. Check the original dirty candidate hashes have not changed since approval; stop on a mismatch. Verify the current Git identity belongs to the authenticated owner and has a GitHub-associated verified email before writing new commits.
2. In each new checkout, verify the staged name list exactly equals its approved group, with no private paths or unrelated files. Compare copied bytes to the approved manifest. Review the staged diff without printing credentials; commit only that group/message. No amend, reset, rebase or squash.
3. Reuse the completed application/R2 test results while their source and relevant dependency files match. Do not rerun broad suites or start databases merely to publish unchanged source. For the newly assembled commits, run the proposal guard, archive/R2 hash checks, staged-diff checks and a fresh redacted candidate/history scan with private paths excluded before reading. No R2 SQL or test draft execution is needed. If assembly reveals an actual code/dependency difference or validation concern, stop and define the targeted check or separately approved implementation rather than silently changing application files.
4. Read-check that the remote remains private, belongs to flienschyF and still has no refs. Pin actual new-branch tips from the approved commit sequences and verify original refs are unchanged. If there is unexpected remote state, a content change, unresolved validation or a commit outside the approved groups, stop before publication for review.

## Explicit first-push refs

Publish seven refs: all five originals at the pinned SHAs plus the two approved new tips. No tags currently exist. Internal tool/recovery refs and dangling recovery objects remain untouched locally and are not automatically published. Do not use `--all`, `--mirror`, pruning, deletion or any force option.

| Source -> destination | Expected source tip |
| --- | --- |
| `refs/heads/main:refs/heads/main` | `bd6802d84f755d969821fb9bcd23d2eb543cc848` |
| `refs/heads/feature/foundation:refs/heads/feature/foundation` | `d06776fbc69d7ef65cf7bf4f2b1d48b58aeab8fe` |
| `refs/heads/feature/ui-ux-redesign:refs/heads/feature/ui-ux-redesign` | `33ace43bf957d9eb081e60037fbdc34e2cddd744` |
| `refs/heads/fix/backend-security-p0:refs/heads/fix/backend-security-p0` | `c507087d10738ec1d851e041f942cbbcb8945680` |
| `refs/heads/integration/ui-backend-security:refs/heads/integration/ui-backend-security` | `c7131583a528510a7117cd280142a8870f45eb4c` |
| `refs/heads/chore/github-bootstrap:refs/heads/chore/github-bootstrap` | `Result of C1 -> C2 -> C3 on c7131583a528510a7117cd280142a8870f45eb4c` |
| `refs/heads/security/ui-prepush-hardening:refs/heads/security/ui-prepush-hardening` | `Result of C5 -> C6 -> C4 on 33ace43bf957d9eb081e60037fbdc34e2cddd744` |

The following is a future command, not an execution performed by this plan. `--atomic` requires the full set to succeed together; stop if the remote cannot support it or any ref is rejected. No fallback push or overwrite is authorized.

```powershell
$voxbazaarPushRefs = @(
  'refs/heads/main:refs/heads/main',
  'refs/heads/feature/foundation:refs/heads/feature/foundation',
  'refs/heads/feature/ui-ux-redesign:refs/heads/feature/ui-ux-redesign',
  'refs/heads/fix/backend-security-p0:refs/heads/fix/backend-security-p0',
  'refs/heads/integration/ui-backend-security:refs/heads/integration/ui-backend-security',
  'refs/heads/chore/github-bootstrap:refs/heads/chore/github-bootstrap',
  'refs/heads/security/ui-prepush-hardening:refs/heads/security/ui-prepush-hardening'
)
git push --atomic origin @voxbazaarPushRefs
```

After the approved push, compare every remote tip with the local approved tip and verify all 25 original commits remain reachable. Preserve all seven branches and all five worktrees. Initial publication of main uses its existing original tip; it is not repointed to integration.

## Default main and reviewed integration

After push, verify the default branch. If necessary, with explicit approval set `main` using `gh repo edit flienschyF/VoxBazaar --default-branch main`. That changes repository metadata, not main source. On the first push main still contains its original baseline; this is deliberate until PR review.

**PR 1:** `chore/github-bootstrap` -> `main`, title `Bootstrap VoxBazaar collaboration with preserved integrated history`. This PR brings the existing integrated UI/backend history plus C1-C3 onto main. No local application merge is needed to construct the bootstrap branch because its base is already integrated. Review the full delta, run the appropriate CI and merge only with an approved merge commit. Do not squash/rebase or delete either branch. The merge adds a new commit while keeping every original ID, parent, author and timestamp intact. This normal reviewed merge is how main becomes the current collaboration baseline. Creating or merging this PR is a separate external action requiring approval; it is not implied by approving the first push.

**PR 2 / follow-up integration:** use `security/ui-prepush-hardening` as the preserved source of the tested pending API patch. After separate implementation authorization, create a new feature/security branch from updated main and port only the missing guard/TLS/verification/test changes into the existing integrated architecture. Do not blindly merge this entire UI-lineage branch or replace whole API files. Retain dedicated runtime/migrator credentials, generated seed accounts, durable payment/recovery behavior, existing migrations and R2 drafts. Rerun the integrated branch relevant tests before proposing its merge-commit PR. Its exact resolved diff/commit list cannot be approved until prepared; no speculative resolution is authorized by this plan.

Until PR 1 merges, main is the original stable historical baseline and the current combined application is available on the integration/bootstrap branches. Until PR 2 merges, pending UI API enhancements remain visible on their explicit snapshot branch; they are not silently represented as integrated.

## Historical and sprint contribution preservation

Keep all 25 original development commits and all five original branch tips unchanged. No resets, rebases, squashes, amended authors or timestamp overrides. Publishing the integration-descended bootstrap and later merging PR 1 makes every original development commit reachable from main without recreating them. No source import into a fresh unrelated Git history is used.

Preserve `docs/collaboration/contribution-baseline.json` exactly and deduplicate by SHA across branches. Original baseline members stay Historical even when merged later; count existing merge commits separately. New preparation/reconciliation commits, new merged PRs, accepted issues and substantive reviews form Collaborative/Sprint metrics using their real times and responsible accounts. GitHub email association may affect profile credit, but the all-time baseline/ledger remains the authoritative preserved history; do not rewrite old commits for profile statistics. Two Project contribution views remain prepared future setup, not activated remotely.

## Nonblocking follow-ups

- Privately confirm Supabase consumers use the post-reset credential/configuration version and required pools/sessions were retired. Rotation consistency remains UNVERIFIED; no values or retired-password testing are required here.
- Retain unsupported historical reuse as UNKNOWN and remediate any actual affected reuse identified; the owner confirms no online application backend existed.
- Reconcile the preserved UI hardening with integrated API architecture; review Docker/migration startup and independent secrets before any actual future deployment.
- Activate reviewed labels/issues/Project views and supported protections only with separate approval. Check plan availability and observed CI/reviewer prerequisites; do not lock out a sole owner or invite collaborators automatically.

## Exact approvals requested; no operation executed

- [ ] Create the two named branches/worktrees at the exact bases/paths and copy only assigned, hash-checked candidate files; leave the original three worktrees unchanged.
- [ ] Stage/commit C1 -> C2 -> C3 on bootstrap and C5 -> C6 -> C4 on the UI snapshot using the listed paths/messages and owner identity.
- [ ] Publish the seven explicit refs with the atomic, non-force command after final validation. Approval may cover the two new tips as the results of those exact commit sequences; report their resulting SHAs. If only commit approval is given, stop before pushing and request push approval with the resulting tips.
- [ ] Verify/set main as GitHub default branch after it exists. This metadata change needs its own explicit approval.
- [ ] Separately approve creation of PR 1 if desired after publication; merging it needs review, successful applicable checks and explicit merge authorization.
- [ ] Later, separately approve preparation/review of the architecture-aware PR 2 changes and any labels/Project/protection activation. None is included in a bare first-push approval.

No branches/worktrees have been created, no branch associations or refs have been changed, and no commits, remote settings, issues, PRs or invitations have been created by preparing this plan. Only the two plan artifacts and two publication-documentation clarifications were written.
