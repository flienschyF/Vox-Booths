# Homepage hero slides: draft migration 0017 (proposal, not applied)

**Status:** draft by pryrjb-lab, waiting for DB review (Maxwel) and the owner's approval. Nothing here runs automatically:
the files in this folder are documentation (`*.sql.draft.txt`), checked by `scripts/security/check-sql-proposals.mjs`.

## What it is for

Marketplace Admin › **Homepage hero** lets staff with the `hero:manage` permission add slides to the homepage hero (photo,
alt text, small label, title, text, optional button), put them in order, and show or hide them, without a developer.
Visitors swipe the slides on phones and use arrows and dots on larger screens. Until now the hero photo was in the code.

## The change

| File | What |
| --- | --- |
| `0017_hero_slides.sql.draft.txt` | One new table, `voxbazaar.hero_slides`, its partial index and the `vb_app` grants. Additive only. |
| `0017_hero_slides.down.sql.draft.txt` | Operator rollback. Refuses while slides exist. |

- **Number.** `docs/database/migrations/NUMBERING.md` (PR #115) lists 0015–0016 for Event Bazaar and "next free: 0017".
  The DB team assigns the final number when it opens the migration PR and renumbers this file if another migration lands
  first (owner rule of 2026-11-30).
- **Constraints carry the rules,** so a bad row can't be written even outside the API: alt text 1–200 characters, title
  1–80, label ≤ 40, text ≤ 200, a button needs both text and link, links are `/path` or `https://…` only, at most 4 image
  sizes, `id` prefix `hsl_`.
- **Privileges.** `PUBLIC` gets nothing. `vb_app` gets `SELECT`, `DELETE`, and column-level `INSERT`/`UPDATE`
  (never `id`/`created_at` on update), the same pattern as `0004_runtime_privileges` and 0015.
- **No triggers or functions.** Permission (`hero:manage`, Super Admin) and the audit log are enforced by the API in the same
  transaction as each change, as for categories and settings.
- Passes the repository migration SQL policy (`assertMigrationPolicy`) as written. `COMMENT ON` is not used because
  that policy does not accept it.

## Safe before and after it is applied

The code ships first and works without the table:

- `GET /api/home` returns `heroSlides: []` when the table is missing (SQLSTATE 42P01), so the homepage keeps its current
  single hero photo (Site images › Hero photo, or the built-in one).
- Marketplace Admin › Homepage hero shows "Waiting for a database update"; every admin write answers
  `503 HERO_SLIDES_NOT_READY`.
- With the table but no shown slide, the homepage still uses the single hero photo. It is never empty.

## For the reviewer: how to adopt and apply

1. Review the SQL and constraints above.
2. Copy `0017_hero_slides.sql.draft.txt` to `apps/api/db/migrations/0017_hero_slides.sql` (after 0015–0016 are on `main`),
   add it to `manifest.json`, move the rollback draft to `docs/database/rollback/0017_hero_slides.down.sql.draft.txt`,
   add 0017 to `NUMBERING.md`, and update the migration tests the way PR #115 did for 0015–0016.
3. Apply with the repository runner and the owner's approval.
4. Check:

```sql
select pg_get_userbyid(relowner) from pg_class where oid = 'voxbazaar.hero_slides'::regclass;        -- vb_owner
select privilege_type from information_schema.role_table_grants
 where table_schema = 'voxbazaar' and table_name = 'hero_slides' and grantee = 'vb_app';            -- SELECT, DELETE
select count(*) from information_schema.role_table_grants
 where table_schema = 'voxbazaar' and table_name = 'hero_slides' and grantee = 'PUBLIC';            -- 0
```

## Tested on a disposable local cluster (PostgreSQL 16, migrations 0001–0014 from `main`)

- Applied as `vb_migrator` with `SET LOCAL ROLE vb_owner` in one transaction: owner `vb_owner`, `vb_app` has
  `SELECT, DELETE` plus the column grants, `PUBLIC` none.
- As `vb_app`: blank alt text, a button without a link, a `//host` link and an update of `created_at` are all refused.
- Before applying: homepage unchanged, admin page shows the notice, writes answer 503. After applying: the full admin
  flow (add, edit, show/hide, reorder, delete) through the API and the browser, the 6-shown and 10-total limits, stale
  edits refused with 409, a Moderator refused with 403, and an audit-log row for every change.
