# VoxBazaar development and publication workflow

This is a prepared workflow. Templates and documentation do not activate GitHub protections, labels, issue records, or Project views by themselves. The private repository and HTTPS origin exist; commits, pushes, remote setup changes, and invitations require their respective approvals.

## Branches and identity

Use `main` as the stable branch and PR base. Preserve the existing `feature/foundation`, `feature/ui-ux-redesign`, `fix/backend-security-p0`, and `integration/ui-backend-security` branches and every worktree. New work uses `feature/<issue>-<topic>`, `fix/<issue>-<topic>`, `security/<issue>-<topic>`, or `docs/<issue>-<topic>`.

Each developer uses a separate GitHub account and their own verified commit email or GitHub-associated noreply address. Check repository-local identity before making a new commit. Do not edit existing authors, committers, dates, or commit objects. Do not create a shared account or share tokens. Optional future signing does not justify changing historical objects.

Use merge commits when merging approved PRs. Disable squash/rebase merge modes and automatic branch deletion when remote settings are separately approved. Keep linear-history requirements off to preserve the existing merge topology. Never force-push, overwrite `main`, prune refs, or automatically remove branches/worktrees.

## Local source checks

Keep dependencies, caches, build output, uploads, private environment files, and local credential stores outside staging. `.gitignore` now covers named environment files such as `database.env` at any depth, while `.env.example` remains trackable. Ignore rules do not sanitize existing history and can be bypassed by a forced add; never force-add a private file.

Run the source-only SQL guard:

```powershell
node scripts/security/check-sql-proposals.mjs
```

Run the maintained scanner against an exported allowlist, not against the live project directory:

```powershell
node scripts/security/scan-secrets.mjs --gitleaks '<absolute path to a verified gitleaks binary>'
```

The scanner exports unique historical blobs reachable from `refs/heads` and `refs/tags`, and tracked/nonignored untracked regular files from all registered worktrees into a temporary directory. Private credential filenames are rejected without reading them, and symlinks are not followed. It runs Gitleaks with built-in rules, full redaction, no repository/custom suppressions or baseline, ignored inline bypass comments, and decoding depth two. Built-in rule exclusions still apply, so human review of defaults remains necessary. It emits only counts and a temporary report location. Its durable summary omits matched text and secret values. Exit 1 means findings or a forbidden private path needs review; exit 2 includes source changes during scanning or other scanner failures.

PDFs are binary and need separate review: extract text, links, and metadata, render every page locally, and inspect the rendered pages for screenshots or visible credentials. Pass a directory containing only generated text extracts using `--pdf-text-dir '<temporary extract directory>'` for the combined scanner run. Keep extracts and page renders out of Git. Re-review new or changed binary documents.

Only publish after a fresh scan of the exact candidate refs and final worktree state, human triage of findings, and the owner-informed publication decision in first-push-readiness-report.md. The latest owner confirmation permits private source publication; unsupported historical reuse and Supabase consumer consistency remain explicit nonblocking development follow-ups. A zero-result scan cannot prove that a demo value was never reused in a deployment. Never read private Supabase credentials during this process.

## Application validation

Use validation appropriate to the changed functionality. The monorepo already defines `pnpm typecheck`, `pnpm test`, and `pnpm build`, but running a broad test command can involve database code. Review the target and test prerequisites first. Use a verified disposable local test database, never the private Supabase target. Offline TLS fake-client tests can be considered for the separate existing TLS change after reviewing its complete dependencies.

Do not run migrations, seeds, reset commands, proposal archives, or database integration tests merely to prepare a GitHub repository. A source-only audit does not certify application correctness or production readiness. CI check names must be observed on real successful runs before making them required.

## Issues, PRs, and board

Use the three forms under `.github/ISSUE_TEMPLATE/` for bugs, enhancements, and development tasks. During triage, set one responsible assignee, appropriate area/type labels, acceptance criteria, Sprint, and Era. Prepared labels are in `labels.proposed.json`; list remote labels and create only missing entries after approval, without overwriting differing existing metadata. `issue-drafts.md` contains reviewable seed issues, not already-created issue numbers.

Use `.github/PULL_REQUEST_TEMPLATE.md`. Explain the concrete problem and resulting behavior, link the issue, and record checks actually run with remaining gaps. Get independent review, resolve conversations, and merge only when acceptance and applicable checks are satisfied. Sensitive vulnerability details use the confidential reporting route in `SECURITY.md`.

Plan a private user-owned Project named `VoxBazaar Development`, linked to the repository, with Status values **Todo**, **In Progress**, **In Review**, and **Done**. Add Sprint (iteration), Era (Historical/Collaborative), assignees, labels, linked PRs, and optional estimates. Recommend two-week sprints; record the actual agreed start date instead of backdating work. Use available completion/merge automation only after review, and move items to In Review when their PR is ready. Done means accepted work, including all required linked PRs.

## Contribution views

Preserve `contribution-baseline.json` as the original 25-commit SHA set. It contains original author/committer identities, timestamps, and parent links. Historical contributions remain Historical when those commits are later merged into `main`. Record the actual collaboration start separately; a timestamp filter alone cannot distinguish old commits merged later.

Prepare two saved Project views:

| View | Project configuration | Linked metrics |
| --- | --- | --- |
| All-Time Contributions | No sprint filter; group issues/PRs by assignee; show Era and Sprint. | Unique original-author nonmerge commits across approved refs, merged PRs by author, accepted issues by responsible assignee, and substantive reviews by reviewer since recorded Git development began. Show merge commits separately. |
| Sprint Contributions | Filter the Sprint field with `sprint:@current`; group by assignee and show Status and linked PRs. Retain previous iterations. | New nonbaseline commits first integrated in the sprint; PRs by merge time; issues by acceptance time and assignee snapshot; reviews by submission time. Keep unmerged work separate. |

Projects does not create items for raw commits or review events. Keep a linked Markdown/CSV per-developer ledger combining Git history with GitHub issue/PR/review data. Deduplicate commits by SHA across branches. Count distinct reviewed PRs and meaningful feedback rather than comment volume. Keep the four measures separate and include complexity, quality, maintenance, and support context. Do not manufacture historical PRs or redistribute historical authorship if a shared identity was used earlier.

Store ledger intervals in UTC and display them in Asia/Irkutsk. A developer's GitHub profile graph is not the authoritative all-time record: default-branch reachability and account-associated email affect commit credit. Review a normal merge PR to bring integrated history into `main`; do not rewrite it to change contribution statistics. [GitHub contribution criteria](https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference).

## Plan-aware protections and bootstrap

Check the actual account plan and supported API behavior before applying `main-protection.proposed.json`. Private repository branch protection requires an eligible plan; do not assume that private GitHub Free repositories enforce it. No plan upgrade or visibility change is authorized. An unsupported manual policy must be described as advisory. [GitHub protected branch availability](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

When supported, require one independent approval, dismissal of stale approvals, approval of the last push by another person, resolved conversations, administrator enforcement, successful observed CI checks, and up-to-date PR branches. Block force pushes and deletion. The existing draft has null required status checks because no check context has been observed yet; complete that setting before declaring full protection active.

Do not require an independent approval until an approved second reviewer is available; a sole owner cannot approve their own PR. Invitations need separate approval. Introduce CI/templates through an approved bootstrap PR, observe the exact successful check context/app, then enable the full rule. Keep `require_code_owner_reviews` off until actual approved account names and CODEOWNERS exist. No protections or invitations have been applied by this preparation task.

## Approval sequence

1. Read the current owner-informed decision in first-push-readiness-report.md and evidence/first-push-decision.json. Private source publication is READY; historical reuse stays UNKNOWN and Supabase post-reset consumer consistency stays UNVERIFIED as development follow-up. Do not reinstate an exhaustive historical-proof requirement or claim rotation is confirmed.
2. Review `first-push-readiness-report.md`, the exact changed paths, and the logical commit groups. Approve a preparation-only commit plan, including its destination branch/worktree, before staging or creating any commit. Keep existing application changes separate.
3. Run the final source checks and redacted scan after any new change. Obtain separate approval for the exact branch names and tip IDs to publish. The exact proposed refs, new branch bases and file-to-commit assignments are listed in first-push-execution-plan.md and first-push-commit-manifest.json. Only branches and operations expressly approved by the owner may be added.
4. Push only the explicitly approved refs to the confirmed private HTTPS origin. Verify every remote SHA. Stop on unexpected remote refs or a non-fast-forward result; do not overwrite or force anything.
5. With separate remote setup approval, create the reviewed labels/issues/Project views, merge the bootstrap PR after review, and apply supported protections after their prerequisites are met. Never invite collaborators automatically.
