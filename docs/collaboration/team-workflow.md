# VoxBazaar team workflow

This is the working guide for everyone developing VoxBazaar. `CONTRIBUTING.md` holds the short rules, and `development-workflow.md` explains why they exist.

## Roles

| Role | Who | Responsibilities |
| --- | --- | --- |
| Project owner | `flienschyF` | Architecture decisions, issue triage and assignment, reviewing and merging integration PRs, and approving any access to Supabase, Stripe or other external services. Also handles security follow-ups and the contribution ledger. |
| Developer | Each invited team member, using their own GitHub account | Owns assigned issues, works on one branch per issue, opens PRs with real test results, and reviews others' PRs when asked. |

Collaborators are invited only by the owner. Nobody is invited automatically.

## Where work lives

All work starts from a GitHub issue. Issues are grouped by milestone:

| Milestone | Issues | Scope |
| --- | --- | --- |
| Database R2 | #3-#4 | Decide how the R2 schema proposal relates to the integrated migrations, and verify its hosted assumptions |
| Backend B1-B16 | #5-#20 | R2 backend plan items. Each issue records what `main` already covers. |
| Payments: Stripe Connect | #21-#27 | Connect onboarding, separate charges and transfers, refunds and disputes, tax, INFORM verification, recovery jobs |
| Shipping API | #28-#31 | Provider choice, backend rates per VendorOrder, labels and tracking, address privacy |
| Frontend Integration | #32-#35 | Real-API end-to-end, checkout payments, payouts and onboarding UI, shipping UI |
| QA & Release Readiness | #36-#40 | Test plan, CI hardening, database-backed CI, device and accessibility QA, money-path coverage |
| Collaboration & Governance | #41-#45 | Project board, merge settings, credential follow-up, contribution ledger, branch retirement |

Labels: `frontend`, `backend`, `database`, `security`, `bug`, `enhancement`, `documentation`.

### Project board

All 43 issues are on the private Project board [VoxBazaar Development](https://github.com/users/flienschyF/projects/1). It has these fields:

| Field | Values | How to use it |
| --- | --- | --- |
| Status | Todo → In Progress → In Review → Done | Move your issue to In Progress when you create its branch, to In Review when its PR is ready, and to Done when the PR is merged and the acceptance criteria are met. |
| Sprint | 2-week iterations, starting Monday 2026-11-09 | The owner assigns issues to a sprint during planning. |
| Era | Historical, Collaborative | New issues and PRs are Collaborative. Historical is reserved for the original 25-commit baseline, which has no board items. |

The Project README explains how to create the All-Time Contributions and Sprint Contributions views. The board counts issues and PRs only; commit and review counts come from `contribution-ledger.md`.

## Branches

Always branch from the latest `main`. Use one branch per issue, named `<type>/<issue>-<short-topic>`:

| Type | Use for | Example |
| --- | --- | --- |
| `feature/` | New behavior | `feature/22-connect-onboarding` |
| `fix/` | Bug fixes | `fix/57-cart-badge-count` |
| `security/` | Security hardening | `security/37-ci-pinned-actions` |
| `docs/` | Documentation only | `docs/44-team-workflow` |

Never commit directly to `main`. The current plan cannot enforce branch protection on a private repository (#42), so this rule depends on everyone following it.

## Pull requests

1. Open a **draft** PR early. Use the PR template and put `Closes #<issue>` in the description.
2. Record the checks you actually ran and their results, such as `pnpm typecheck`, `pnpm test` and any focused suites. Payments, payouts and tax changes must include tests.
3. CI (`CI / verify`) must pass on the latest commit.
4. Mark the PR ready for review. The owner reviews integration-sensitive changes: database, payments, security and the API contract. When another developer is available, ask them to review too.
5. The owner merges with **Create a merge commit**. Never squash or rebase. Don't delete branches unless the owner approves.

Never force-push a branch someone else has pulled, and never rewrite published history. If a PR needs changes, add new commits.

## Contribution tracking

Credit comes from real activity under each person's own account:

- **Commits:** author yourself with your own name and a verified email (or your GitHub noreply address). Never commit under another person's identity, and never create commits only to raise a count.
- **Pull requests:** whoever opens a PR is its author. The merged PR is the unit of delivered work.
- **Reviews:** submitted PR reviews count for the reviewer.
- **Issues:** the assignee is responsible. Done means its acceptance criteria are met and the linked PRs are merged.
- **AI assistance:** if a tool such as Claude Code or Codex wrote part of a change, say so in the PR. A `Co-Authored-By` trailer from the tool is acceptable; inventing human co-authors is not.

`contribution-baseline.json` keeps the original 25 commits as the **Historical** era, unchanged. Work merged after the publication bootstrap is the **Collaborative** era. `contribution-ledger.md` is the per-sprint record, updated by the owner at each sprint close (#44). Commit counts and lines changed are context, not a performance score.

## Safety rules that always apply

- Money is integer cents, and all pricing, fee, tax and payout math happens on the backend.
- Keep `/api/*` paths and fields stable for web and mobile.
- No Supabase, Stripe or external-service access without the owner's approval. No SQL against shared databases, and no execution of the R2 drafts.
- Never commit `.env` files, keys or passwords. Run the secret scan described in `development-workflow.md` before sensitive PRs.
