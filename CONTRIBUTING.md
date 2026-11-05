# Contributing to VoxBazaar

**Start here:** `docs/collaboration/team-workflow.md` covers roles, milestones and issues, branch naming, the PR review flow and contribution tracking. `docs/collaboration/contribution-ledger.md` is the per-sprint contribution record.

Use your own GitHub account and your own verified commit email (or the GitHub-provided noreply address associated with your account). Check `git config user.name` and `git config user.email` before your first commit. Never share another developer's identity or access token.

Keep `main` stable. Track work in an issue with an assignee, area label, acceptance criteria, and Sprint. Start new work on `feature/<issue>-<topic>`, `fix/<issue>-<topic>`, `security/<issue>-<topic>`, or `docs/<issue>-<topic>`. Preserve every existing branch and worktree. Do not switch a dirty worktree or overwrite someone else's uncommitted changes.

Before staging, review the file names, diff, and redacted secret-audit results. Stage explicit paths or selected hunks. Never add private environment files or credentials, including by forcing an ignored file into Git. Use `.env.example` placeholders for configuration documentation.

Open a pull request with the repository template, link the issue, describe resulting behavior, and provide actual validation results. Use a reviewer other than the author/last pusher when available and approved. Merge with a merge commit after review; preserve original commits, authorship, and timestamps. Do not force-push, reset/rebase published history, squash historical commits, or delete existing branches/worktrees.

An issue moves to Done when its acceptance criteria and linked PRs are complete. Keep Historical and Collaborative contributions distinct, using the SHA membership in `docs/collaboration/contribution-baseline.json`. Count commits, merged PRs, accepted issues, and submitted reviews separately. Do not treat commit count or lines changed as a standalone performance score.

See `docs/collaboration/development-workflow.md` for validation, branch protections, sprint reporting, and publication approvals. Follow `SECURITY.md` for sensitive reports. Do not run database proposals or private database operations during ordinary repository administration.
