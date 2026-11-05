# Prepared GitHub Issues

These are local drafts, not GitHub issue records. Local IDs below are planning identifiers; replace them with real GitHub issue links only after creation is approved. Leave assignees and sprint dates unset until real owners and the first iteration are agreed. Do not include credential values or private environment paths in the issues.

## PREP-01: Resolve historical development credential reuse before publication

Labels: `security`, `backend`. Era: Collaborative. Status: Todo.

The owner currently reports that reuse of historical demo passwords/development JWT defaults is unknown. A zero-result source scan cannot determine real-service reuse.

Acceptance criteria:

- Owner verifies that historical defaults were never used for real services, or rotates affected values through an approved private process.
- Record only the decision, affected category, and completion status; do not attach values or private environment files.
- Publication gate is explicitly cleared before the first push.

## PREP-02: Publish reviewed preparation scaffolding while preserving all branch tips

Labels: `documentation`, `security`. Era: Collaborative. Status: Todo. Depends on PREP-01 and commit/push approval.

Acceptance criteria:

- Review explicit preparation paths, final scanner evidence, SQL guard results, and the intended commit branch/worktree.
- Preserve the five original branch tips, all worktrees, original commit objects, and contribution baseline.
- Stage/commit only after approval; push only separately approved refs without force or deletion.
- Verify private repository owner, HTTPS origin, and resulting remote SHA IDs.

## PREP-03: Reconcile TLS connectivity work with integrated backend security

Labels: `backend`, `security`, `database`. Era: Collaborative. Status: Todo.

The dirty UI worktree contains TLS configuration, an opt-in verifier, tests, and docs; integration already has additional configuration/security guards.

Acceptance criteria:

- Review both implementations and retain backend validation, TLS verification, and sanitized errors.
- Treat verifier, imports, scripts, tests, README, and `.env.example` as one coherent change.
- Validate offline using fake clients; any real connection requires separate target-specific approval.
- Keep private Supabase configuration outside Git and outside review artifacts.

## PREP-04: Review and approve database proposals separately from executable migrations

Labels: `database`, `security`. Era: Collaborative. Status: Todo.

Acceptance criteria:

- Review R1's destructive public-schema reset and broad grant, R2's proposed schema/privileges, and the destructive R2 rollback.
- Keep archives as `.sql.proposal.txt`, preserve original bytes/hashes, and pass the source-only SQL guard.
- Resolve schema/runtime compatibility and the role model before introducing any migration.
- No proposal execution, private database changes, or reset/seed operation occurs under repository-setup approval.

## PREP-05: Bootstrap reviewed CI and enable supported main protection

Labels: `security`, `backend`, `documentation`. Era: Collaborative. Status: Todo.

Acceptance criteria:

- Review current CI's disposable test target and its test prerequisites before running database-dependent checks.
- Prepare explicit read-only Actions permissions, checkout without persisted credentials, and reviewed immutable action pins in a separate CI change.
- Observe successful check contexts/app identities; only then require the exact checks on main.
- Verify plan support, an eligible second reviewer, and administrator enforcement before enabling full review requirements.
- Keep merge commits enabled, linear-history enforcement off, and force pushes/deletion disabled; no automatic invitations or plan upgrades.

## PREP-06: Create development board and contribution views

Labels: `documentation`, `enhancement`. Era: Collaborative. Status: Todo.

Acceptance criteria:

- Create the private Project only after approval, with Todo, In Progress, In Review, and Done.
- Add Sprint and Era fields and the saved All-Time Contributions and Sprint Contributions views.
- Link a per-developer ledger for commits, merged PRs, accepted issues, and submitted reviews; do not claim Project items automatically count commits/reviews.
- Preserve original 25-commit membership, deduplicate SHA counts, and record future sprint closeout snapshots.
- Each developer uses their own account and verified email; no historical authorship or timestamp edits.

## PREP-07: Review integrated frontend and backend before promotion to main

Labels: `frontend`, `backend`. Era: Collaborative. Status: Todo.

Acceptance criteria:

- Use the existing integration branch as a review candidate because it includes all original branch-reachable history.
- Validate relevant frontend/backend behavior on an approved disposable local target; distinguish current checks from prior recorded test evidence.
- Reconcile Windows upload paths and type annotation fixes without duplicating work already present on backend/integration.
- Promote via a normal reviewed merge PR, retaining all commits and existing branches/worktrees.
