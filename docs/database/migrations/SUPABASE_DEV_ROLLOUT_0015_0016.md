# Supabase development rollout: Bazaar Day migrations 0015–0016

**Status: DONE.** The development project is at **0018**: 0015 and 0016 were applied on 2026-12-10, 0017 on 2026-12-13 and
0018 on 2026-12-14. This file was the rollout plan; the day-of sequence (prerequisites, backup, steps S0–S9, approval list)
no longer applies and has been removed. No hosted detail (project reference, host, role set-up, row data) is recorded here
or anywhere else in Git; the owner holds that evidence privately.

## What was rolled out

| Migration | File | Content |
| --- | --- | --- |
| 0015 | `0015_bazaar_events.sql` | `bazaar_events` + status history, staff-only guard, RLS |
| 0016 | `0016_event_booths_and_claims.sql` | `event_booths` + status history, `claim_bazaar_booth` / `withdraw_bazaar_booth`, RLS |
| 0017 | `0017_shop_store_hours.sql` | `shops.store_hours` (weekly schedule and days off), `UPDATE (store_hours)` for `vb_app` |
| 0018 | `0018_follows_and_reminders.sql` | `shop_follows`, `bazaar_reminders`, column-level grants for `vb_app` |

Checksums are those of `apps/api/db/migrations/manifest.json`.

## Pull requests

- Merged: #115 (the migrations, reworked from Event Bazaar to Bazaar Day) and #122 (this plan).
- #118 (the first API draft, still on the Event Bazaar routes) was **closed without merge**. The Bazaar Day API that is
  actually used was merged through **#134** and **#135**.

## What stays useful

- **Reverse scripts:** `docs/database/rollback/` (`0015_…` and `0016_…` `.down.sql.draft.txt`; the 0017 and 0018 drafts come in a separate PR). Each refuses unless its
  migration is the latest applied one, and the data-bearing ones refuse while rows exist. Reverse in descending order.
- **Local verification (disposable cluster, no hosted access):** `docs/database/audit/tools/verify-bazaar-day.sh`,
  `verify-bazaar-day-api.sh` and `verify-follows.sh`. `VBX_PG_IMAGE=postgres:17.11` runs the server from that Docker image.
- **Read-only catalog checks:** `docs/database/audit/tools/event-rollout-checks.sql` (counts and booleans only, inside a
  `READ ONLY` transaction). Expected values on a local cluster: 27 `voxbazaar` tables at 0014, 29 after 0015, 31 after 0016;
  5 new functions with 0015 and 5 more with 0016; 0 functions executable by PUBLIC; RLS on (not forced) for the 4 Bazaar
  tables with 6 policies, every one `TO vb_app`.
- **Design and plan:** `docs/database/proposals/bazaar-day/MIGRATION_PLAN.md`.

## Open items

- A hosted dump with a restore test (the old plan's backup step) was not part of this rollout. Decide whether to schedule it
  (`docs/database/DEV_BACKUP_PLAN.md`).
- The ADMIN/TEMP trust record `docs/database/policies/dev-admin-temp-acceptance.json` expired on 2026-12-06. See the
  recommendation in the pull request that closes this file; renewing it is the owner's decision.
