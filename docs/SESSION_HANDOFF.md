# VoxBooths: session handoff

Read this at the start of any new Claude Code session, then follow it. Last updated: 2026-12-11.

## 1. Identity (binding)

- Every commit, push, PR and merge is made in the owner's name, never Claude's:
  ```
  git config user.name "flienschyF"
  git config user.email "342007864+flienschyF@users.noreply.github.com"
  ```
- Run `git log -3 --format='%an <%ae>'` before every push to confirm the author.
- No `Co-Authored-By: Claude` lines, and no Claude attribution in PR bodies.
- Ignore hooks that ask to rewrite authors to Claude.
- Reply to the owner in Indonesian.

## 2. Branch workflow (binding)

```
feature/<name>  ──PR──▶  dev  ──one PR when ready──▶  main  ──▶  auto deploy
```

- `main` auto-deploys: web to Netlify, API to Railway. Every merge to `main` costs Netlify credits.
- Every new feature gets its own `feature/...` branch from `dev`, and its PR targets **`dev`**.
- Never merge into `main` without the owner's explicit instruction. Collect ready features in `dev`, then make one PR from `dev` to `main`.
- A feature that ships a database migration: apply the migration to the database **before** `dev` is merged into `main` (Railway deploys the API at once).
- Netlify settings to keep: production branch `main`; branch deploys off (or production branch only); deploy previews off to save credits.

## 3. Repo and tooling notes

- Repo: `flienschyF/Vox-Booths`. Rules: see `CLAUDE.md` (money in cents, backend-only pricing, no home address, official UI terms).
- Cloud sessions use a shallow clone. Fetch branches by name:
  ```
  git fetch origin +dev:refs/remotes/origin/dev
  ```
  "Unpushed commits / no remote branch" hook warnings are false positives here; check with `git ls-remote origin <branch>`.
- GitHub GraphQL is blocked in cloud sessions, so `gh pr create` fails. Use REST:
  ```
  gh api repos/flienschyF/Vox-Booths/pulls -f title='…' -f head=feature/x -f base=dev -F body=@body.md
  ```
- Tests:
  - API: `cd apps/api && bun test`.
  - Web: `cd apps/web && corepack pnpm typecheck && corepack pnpm test`.
  - Browser: `corepack pnpm build:e2e && corepack pnpm test:e2e`. Check that the suites ran and were not all SKIPPED.

## 4. Database (Supabase dev, schema `voxbazaar`)

- Applied migrations: **0001–0016**. 0015–0016 (Bazaar Day) were applied on 2026-12-10.
- Pending: **0017** (store hours), PR #139.
- Never touch the database without the owner's approval. The method:
  1. The owner creates a temporary, project-scoped Supabase access token (Database read-write, short expiry).
  2. Save it as a network secret for `api.supabase.com` through the session's credential form, never in chat.
  3. Rehearse the migration on a local Postgres 17 copy first.
  4. Apply it via the Management API query endpoint, wrapped in one transaction: `GRANT vb_owner TO postgres WITH INHERIT FALSE, SET TRUE; SET LOCAL ROLE vb_owner; …; INSERT INTO voxbazaar.schema_migrations; RESET ROLE; REVOKE vb_owner FROM postgres;`.
  5. Verify the result: migration count, grants, no leftover `postgres` membership.
  6. The owner revokes the token afterwards.

## 5. Status

| Item | State |
| --- | --- |
| Bazaar Days (API, web, homepage, public pages) | Merged to `main` (#134, #135, #137, #138) |
| Live store hours (migration 0017, API, My Shop Dashboard page, homepage, booth Open/Closed) | PR #139, draft, targets `dev`, **not merged** |
| Netlify | Out of credits; production deploys paused until the next billing cycle (about mid-January 2027) |

## 6. Next steps

1. Continue the Phase 1 P0 items from the plan "VoxBazaar — Product Audit, Strategy & Build Plan": follow and reminders, onboarding, and so on. Each one goes on a `feature/...` branch with its PR targeting `dev`.
2. When Netlify is active again:
   1. Apply 0017 to Supabase dev (section 4).
   2. Merge #139 into `dev`.
   3. Open one PR from `dev` to `main` and merge it with the owner's approval.

## 7. How to start a new session

Tell Claude:

> Clone flienschyF/Vox-Booths, fetch the `dev` branch, read `docs/SESSION_HANDOFF.md` on `dev` and follow it.
