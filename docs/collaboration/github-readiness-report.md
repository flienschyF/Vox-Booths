# VoxBazaar GitHub collaboration readiness

> Historical preparation snapshot; current publication verdict and owner follow-ups are in first-push-readiness-report.md. The exact proposed execution is in first-push-execution-plan.md. Earlier blockers/settings drafts here are not current authorization or proof of active GitHub settings.

> Earlier Phase 1/2 snapshot. Phase 3 subsequently created the private `flienschyF/VoxBazaar` repository and configured HTTPS origin. For the current applied preparation, scanner/PDF evidence, remaining blockers, and approval sequence, see `first-push-readiness-report.md` and `development-workflow.md`.

Prepared on 5 November 2026, Asia/Irkutsk. Phases 1 and 2 are complete as a local inspection and preparation pass. Repository publication is pending approval and the remaining security checks below.

## Outcome and scope

No existing source file, branch tip, commit, author, timestamp, worktree, remote, Git configuration, or staged change was intentionally modified. No commit, checkout, reset, clean, stash, merge, branch deletion, garbage collection, push, collaborator invitation, or authenticated GitHub operation was performed. The private Supabase credential file was not opened, copied, sourced, or passed to a program. No database connection or migration was attempted.

Only the six new files in this `docs/collaboration/` directory were prepared for review. They remain untracked and uncommitted. Proposed settings and ignore patterns have not been applied. Public GitHub documentation was consulted to check current product limitations.

## Repository inventory

| Branch | Tip | Reachable commits | Worktree |
| --- | --- | ---: | --- |
| `main` | `bd6802d` | 1 | Not checked out |
| `feature/foundation` | `d06776f` | 2 | Not checked out |
| `feature/ui-ux-redesign` | `33ace43` | 11 | `C:/PROJECT VBAZAAR/voxbazaar` (active) |
| `fix/backend-security-p0` | `c507087` | 9 | `C:/PROJECT VBAZAAR/voxbazaar-backend-security-p0` |
| `integration/ui-backend-security` | `c713158` | 25 | `C:/PROJECT VBAZAAR/voxbazaar-integration` |

There are 25 unique commits reachable from the five branches, including two merge commits. Counts in this table overlap and must not be added together. Development history begins at `bd6802d84f755d969821fb9bcd23d2eb543cc848`, dated 2 November 2026 at 12:02:42 +08:00. All recorded reachable author and committer identities currently use `flienschyF` with the same configured email. Its association with a verified GitHub account has not been checked. All 25 commits are unsigned; no retroactive signing or rewriting is proposed.

`integration/ui-backend-security` contains every branch's committed tip. It is 14 commits ahead of the active UI branch and 16 ahead of the backend security branch. The UI branch is 10 ahead of `main`. Keep these refs and their histories intact; review integration into `main` later through a normal merge PR.

No Git remote, tags, or active stash refs were found. Both linked worktrees are clean. Git initially refused the linked worktrees because the sandbox account differs from their owner; inspection used exact, command-scoped `safe.directory` exceptions, with optional locks disabled. No persistent ownership exception was added.

`git fsck --full --strict --no-reflogs` completed successfully. It reported 16 dangling trees and a dangling stash-like WIP commit `8a17854ef9528d8a24951b6e1f2b4f3fdc6a7e1a`, whose additional parent is `ea98209dd055bd70562dab8b74edc04a0cb0c134`. These two extra commit objects were included in the supplemental security scan, but are outside the 25-commit branch contribution baseline. They remain untouched. A regular branch push will not preserve unreferenced objects on GitHub. Before any future pruning or migration, retain a secure local object-store backup and review whether these recovery objects should receive a local archival ref. Do not publish recovery objects without a separate review.

## Existing uncommitted work

The active worktree initially had 218 tracked files, eight modified tracked files, four untracked files, and no staged changes. The tracked diff was 64 insertions and six deletions. The six collaboration drafts are additional untracked files created by this task.

Modified tracked files:

- `apps/api/.env.example`
- `apps/api/README.md`
- `apps/api/package.json`
- `apps/api/src/lib/db.ts`
- `apps/api/src/lib/env.ts`
- `apps/api/src/lib/services.ts`
- `apps/api/src/routes/auth.ts`
- `apps/api/src/routes/seller.ts`

Existing untracked files:

- `apps/api/scripts/verify-database.ts`
- `apps/api/src/lib/database-tls.ts`
- `apps/api/test/database-tls.test.ts`
- `docs/database/proposals/voxbazaar-database-r1.sql`

These changes concern database TLS configuration and an opt-in verifier, Windows upload paths, API type annotations, and a separate database schema proposal. They are existing work, not changes implemented during this task. `git diff --check` passed. Application builds and tests were not run as part of the collaboration audit; no claim of functional validation is made.

## Security findings

| Finding | Assessment and next action |
| --- | --- |
| Named environment files are not ignored | **Fix before staging new work.** `database.env`, nested `database.env`, `database.env.local`, and `secrets.env` are currently eligible for accidental addition. Review `gitignore-additions.proposed.txt` and append the approved patterns. |
| Local credential stores have ignore gaps | `.aws/credentials` and extensionless SSH private key names are not ignored. Proposed patterns cover those names and additional local credential stores. |
| Private environments are currently excluded | `apps/api/.env` and `apps/web/.env.local` are present but ignored. Their contents were not read. The external private Supabase file was never accessed. `.env.example` templates remain trackable. |
| Reachable history contains no private environment or key file paths | Across 25 branch-reachable commits, plus the two extra recovery commits, no `database.env`, private `.env`, or private key file was identified by filename. This is a filename and content-pattern audit, not a guarantee that every possible secret is absent. |
| No confirmed live token or private key detected in scanned text | Scanned 435 unique historical blobs, plus tracked and nonignored untracked text in all three worktrees. Checked recognizable provider tokens, JWTs, private-key headers, credential URLs, and credential assignments. The key-header finding in `database-tls.test.ts:70` is a deliberately invalid test string, not a usable key. Other reviewed matches are templates, development defaults, or test fixtures. Values are intentionally omitted from this report. |
| Development seed credentials are present in existing history | Baseline `apps/api/db/fixtures.js`, `apps/api/db/seed.ts`, and related README content contain demo account passwords; later backend security work changes seed handling. Treat historical defaults as public knowledge. Confirm they were never reused for real services; rotate any reused value before publishing. Deleting a current line would not remove it from history. No history rewrite is proposed. |
| Tracked `.npmrc` is not currently an auth file | The same single-line blob is used by all worktrees and the inspected history. It contains no detected auth assignments, credential URL, or environment token references. Keep scanning it before future commits instead of blindly ignoring this tracked configuration file. |
| The database proposal needs a separate review | `voxbazaar-database-r1.sql` contains `DROP SCHEMA IF EXISTS public CASCADE` and `GRANT ALL ON SCHEMA public TO public`. Its 25 created tables include migration bookkeeping; its only inserts are migration bookkeeping records, not a customer data dump. Hold it out of a routine connectivity or collaboration commit and never execute it against the private database during this setup. |
| PDF audit has a remaining manual step | `docs/VoxBazaar Recommendations.pdf` is a tracked 3.3 MB binary document. A heuristic check of raw data and 119 decoded streams found no recognizable token, private-key marker, or database credential URL. It has Unicode character maps and 32 images, so encoded text and image content are not cleared. Review the PDF locally for sensitive information before any branch is published. No PDF extraction/OCR dependency was installed. |
| Ignore rules do not guard all SQL dumps | Compressed dumps and common database backup formats are covered; arbitrary plain `.sql` files are intentionally trackable for source migrations. Proposed rules exclude dedicated `backups/` and `dumps/` directories. Review SQL additions individually. |
| CI is present, but requires remote validation | `.github/workflows/ci.yml` defines the `verify` job: frozen pnpm install, typecheck, tests, and build with a disposable PostgreSQL service. It has no explicit read-only token permissions and uses action version tags. Recommend a separate CI hardening commit for `permissions: contents: read`, checkout without persisted credentials, and reviewed immutable action pins. Never supply production/Supabase credentials to this workflow. |

Ignored dependencies, build output, caches, uploads, local private environment contents, and credential stores outside the worktrees were not content-scanned. No general-purpose secret scanner was available on PATH; this was a custom local pattern audit. Obtain a redacted full-history scan with a maintained scanner and complete the PDF review before approving a push. If a real credential is found, revoke/rotate it and stop publication for a remediation decision; never silently rewrite history.

## Logical commit recommendations

These are candidate groups, not authorization to commit. Stage explicit paths or selected hunks only after approval; do not use `git add .` or `git add -A`.

| Proposed commit | Files and review conditions |
| --- | --- |
| `chore(security): harden local credential ignore rules` | Approved additions to `.gitignore` only. Verify `database.env` and nested named environment files are ignored while `.env.example` and SQL migrations remain trackable. The proposal file itself does not change active ignore behavior. |
| `fix(api): enforce verified database TLS and add opt-in connectivity checks` | `.env.example`, README connectivity section, `package.json`, `src/lib/db.ts`, `src/lib/env.ts`, new `src/lib/database-tls.ts`, new `scripts/verify-database.ts`, and new `test/database-tls.test.ts`. Review the complete group together and reconcile it with the newer database validation on the backend/integration branches. Validate with the offline fake-client tests without accessing private credentials. |
| `fix(api): normalize Windows upload paths` | `src/lib/services.ts`. The same Windows path concern has already been addressed on the backend/integration branches, but their full files differ. Compare implementations before creating a duplicate change. |
| `fix(api): type registration and product validation intermediates` | `src/routes/auth.ts` and `src/routes/seller.ts`. `auth.ts` already matches the committed backend/integration version exactly; `seller.ts` has other branch differences. Avoid redundant commits and reconcile through a reviewed integration strategy after the dirty work is safely committed. |
| `docs(collaboration): record GitHub workflow and contribution baseline` | Reviewed collaboration documentation and approved final configuration. The six draft files can be reviewed without adding existing application changes. Applying settings remains a separate remote action. |
| Hold: `docs(database): retain R1 schema proposal for review` | The SQL proposal needs its own database/security issue and PR, with the destructive reset and grants explicitly reviewed. It is not an executable migration recommendation. |

Do not merge branches or switch this dirty worktree as part of preparation. Do not copy newer branch files over these changes. Any later merge resolution must preserve both lines of work and receive its own validation.

## GitHub setup proposal, pending approval

`gh` was not found on PATH, in standard GitHub CLI install directories, or at the standard WinGet link. GitHub authentication, the active account login, the account plan, and whether a repository named `VoxBazaar` already exists are unverified. The Git commit identity is not proof of the desired GitHub owner.

After approval, install GitHub CLI if needed and authenticate interactively as the user's own account. Check the owner and plan without printing tokens:

```powershell
gh auth status --hostname github.com
$githubOwner = gh api user --jq '.login'
gh api user --jq '{login: .login, plan: .plan.name}'
gh repo view "$githubOwner/VoxBazaar" --json nameWithOwner,isPrivate,url,defaultBranchRef
```

If the name exists, inspect it and stop before attaching or pushing unless its ownership, privacy, contents, and user intent are clear. A permission/authentication/network failure is not proof that the repository does not exist.

With explicit repository-creation approval and confirmed name availability, create an **empty private** repository under that authenticated personal account. Do not initialize it with a README, license, or `.gitignore`, and do not use a command that also pushes:

```powershell
gh repo create "$githubOwner/VoxBazaar" --private
gh repo view "$githubOwner/VoxBazaar" --json nameWithOwner,isPrivate,url
```

With approval for configuring `origin`, first recheck that no remote has appeared, then add a credential-free URL. Do not replace any newly existing remote:

```powershell
git remote -v
git remote add origin "https://github.com/$githubOwner/VoxBazaar.git"
git remote get-url origin
git ls-remote origin
```

Stop if the remote has unexpected refs. Setting up a new empty remote does not require moving any local branch. Check privacy and owner again before any upload.

Only after separate **push approval**, completion of the security gates, and a fresh review of the current tips, publish the five explicitly named branches:

```powershell
git push --set-upstream origin main feature/foundation feature/ui-ux-redesign fix/backend-security-p0 integration/ui-backend-security
git ls-remote --heads origin
```

Compare all five full remote object IDs with the approved local manifest. This creates the remote `main` at the existing local `main` tip; it does not replace local `main` with the integration branch. If a remote ref exists and differs, stop. Do not use force, mirror, prune, or automatic deletion. Tags are currently absent; do not invent historical release tags. Uncommitted files and local worktree layouts are not transferred by a push and remain preserved locally.

Confirm `main` as the GitHub default branch after it exists remotely. Existing source commits do not need to be recommitted to establish the repository.

## Team workflow and plan-aware protections

Keep `main` stable. Use short-lived `feature/<issue>-<topic>`, `fix/<issue>-<topic>`, `security/<issue>-<topic>`, and `docs/<issue>-<topic>` branches for new work. Preserve every existing branch and worktree. Use issues with acceptance criteria, link PRs using `Closes #...` when appropriate, include validation evidence, and resolve review threads before merging.

Use merge commits for PRs. Disable squash merges, rebase merges, and automatic head-branch deletion using `repository-settings.proposed.json`. Do not require linear history, which would conflict with preserving the current merge history. Do not amend, rebase, or change author information on existing commits. Future signing can be optional without re-signing historical objects.

For a private personal repository, server-enforced protected branches and required reviews need GitHub Pro or another supported paid plan. GitHub Free private repositories do not provide these protections. Verify the actual plan first; never change repository visibility or purchase/upgrade a plan automatically. If unavailable, document a manual PR/review policy as advisory and keep write access limited; do not describe it as enforced. [GitHub protected branch availability](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

When supported, proposed protection for `main` requires one independent approval, dismissal of stale approvals, approval of the last push by someone other than its pusher, resolved conversations, enforcement for administrators, and blocked force pushes/deletion. The draft deliberately leaves `required_status_checks` null until a real successful CI check and its exact context/app identity have been observed remotely. Then require that observed check with up-to-date branches. The current workflow/job are `CI` / `verify`; do not guess the required API context before the first run.

Do not activate the approval requirement until an approved eligible second reviewer exists, or the sole owner could be unable to merge. Collaborator invitations require separate approval. Bootstrap CI through a separately approved PR before requiring its checks. Set CODEOWNERS only after real approved account names are known; `require_code_owner_reviews` is false in the draft. A broad deny-force-push/deletion ruleset for other existing branches may be added if the verified plan supports it; do not apply a PR-only rule to every topic branch because that would block ordinary topic-branch development.

The draft protection is a reviewable API payload, not an applied rule. Its null status checks are a staging state and must be completed after CI verification before declaring `main` fully protected. No repository setting has been changed.

## Labels and Projects plan

`labels.proposed.json` contains the seven requested labels: `frontend`, `backend`, `database`, `security`, `bug`, `enhancement`, and `documentation`, with colors and descriptions. After approval, list existing labels first, create missing labels, and review mismatches rather than overwriting existing metadata. Do not paste credentials or vulnerability exploit details into issue bodies.

Create a private user-owned Project called `VoxBazaar Development` after approval. Link the private repository. Set its Status choices to **Todo**, **In Progress**, **In Review**, and **Done**. Add Assignees, Labels, linked PRs, an iteration field named **Sprint**, an **Era** field (`Historical`, `Collaborative`), and optional Estimate and acceptance-date fields. Recommend two-week sprints; confirm the first start date during setup rather than backdating earlier work into invented sprints.

The delivery board uses Status for its columns. Use available built-in workflows to mark completed/merged work Done. Set In Review when a PR is ready, manually unless a reviewed automation supports it. An issue is Done only when its acceptance criteria and linked PRs are complete, not merely because a code change was opened. [GitHub board layouts](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout).

Prepare these two saved contribution views plus a per-developer metrics ledger:

1. **All-Time Contributions**: no sprint/date filter; show all available issues and PRs grouped by assignee, with Era and Sprint visible. Link the historical commit baseline and the per-author commit/PR/issue/review ledger. The commit ledger begins at the original root, even while commits remain on non-default branches.
2. **Sprint Contributions**: filter the Sprint iteration to `@current` (for a field named Sprint, `sprint:@current`); group by assignee and show Status, linked PRs, and estimates. Retain every completed iteration and export an immutable per-developer closeout for each sprint. [GitHub iteration fields and filters](https://docs.github.com/en/issues/planning-and-tracking-with-projects/understanding-fields/about-iteration-fields).

GitHub Project items are issues and PRs; raw commits and code reviews are not standalone Project items. The two views organize delivery work. A linked Markdown/CSV ledger generated from Git plus GitHub issue/PR/review data supplies the four contribution measures. Do not claim the board automatically counts commits or reviews.

## Contribution integrity and measurement

`contribution-baseline.json` records all 25 unique branch-reachable commit IDs with original authors, committers, author/commit dates, parent IDs, and branch tips. It is a cutoff manifest, not a new Git history. Record the actual collaboration start time only when collaboration begins. Use membership in this immutable commit set to distinguish historical work; old author dates and merge dates alone can misclassify commits brought into `main` later.

Count existing historical authors exactly as recorded. The baseline currently has one author identity; if more people worked under that shared identity, Git alone cannot reconstruct their individual historical attribution. Keep any separately documented historical work as provenance notes without changing commit metadata or inventing historical PR/review events.

| Measure | All-time definition | Sprint definition |
| --- | --- | --- |
| Commits | Unique nonmerge SHAs per original author across the approved published refs; show merge commits separately. Never sum counts from overlapping branches. | New nonbaseline nonmerge commits first integrated through PRs during the sprint, credited to original authors; keep unmerged work separate. A historical commit merged during a new sprint stays Historical. |
| Merged PRs | PRs authored by each developer and merged into `main`; preserve links and merge dates. | Filter by `mergedAt` in the sprint interval and credit the PR author, with coauthors reported where documented. |
| Completed issues | Accepted issues with recorded responsible assignees and linked evidence. | Issues meeting acceptance criteria in the sprint; snapshot assignees and acceptance time at closeout. Reopened/incomplete issues are not completed output. |
| Reviews | Substantive submitted reviews by each reviewer, excluding pending/self/bot activity. | Use review submission time; report distinct reviewed PRs and substantive feedback rather than inflated comment counts. |

Store reporting intervals as UTC instants and display them in Asia/Irkutsk. Use sprint merge/acceptance/review events for delivery timing; retain original commit timestamps unchanged. Do not award the same integration commit again in every sprint. Keep effort estimates, quality, complexity, security work, and support context alongside counts; do not use commit count or lines changed as a standalone performance score.

Each developer must authenticate with their own GitHub account and configure their own verified commit email (or their GitHub-provided noreply address). Verify email association in the developer's own settings; never share the owner's Git identity or token. Set repository-local `user.name`, `user.email`, and optionally `user.useConfigOnly=true` for future commits only. Do not use an author rewrite, timestamp rewrite, `.mailmap` substitution, or historical squash to manufacture attribution.

GitHub's profile contribution graph is not the complete all-time ledger. Commit credit depends on an account-associated email and qualifying default-branch history; simply pushing topic branches does not show every historical commit on the profile. An approved merge PR from the integration branch into `main` can bring the original history into the default branch without rewriting it. Private activity can be shown as anonymized counts if each developer chooses. [GitHub contribution criteria](https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference), [private contribution visibility](https://docs.github.com/en/account-and-profile/how-tos/contribution-settings).

## Approval checkpoints and exact next steps

1. Review this report and the five supporting draft files. Finish manual PDF review, confirm demo credentials were not reused, and obtain a redacted maintained-scanner result for history before publication.
2. Approve applying ignore hardening and select the exact logical commit groups, if any. Review staged path names, redacted secret-scan results, and the staged diff before separately approving each commit. Existing branches can be uploaded without committing the dirty worktree.
3. Approve Phase 3 account inspection/authentication, empty private repository creation, and safe `origin` configuration. Confirm the authenticated login is the intended personal owner and check the plan/name collision. No repository creation has been attempted.
4. Approve the explicit five-branch push after the security gate and exact tips have been reviewed. Verify every remote SHA, privacy, owner, and `main` as default. Leave all local branches and worktrees in place.
5. Approve the remote repository settings, seven labels, private Project, and supported protection settings. Observe real CI checks, resolve bootstrap/reviewer prerequisites, then activate the full protection. Ask separately before inviting any collaborator.
6. Create an approved integration PR into `main` when ready; merge with preserved commits after review and validation. Start the first collaboration sprint and retain the Historical baseline as a separate reporting era.

The immediate requested decision is approval to proceed to Phase 3 account/plan verification, private repository creation, and `origin` configuration. Commit and push approval remain separate. The external Supabase credential file stays outside this workflow.
