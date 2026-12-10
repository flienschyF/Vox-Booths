# Bazaar Day: database migration plan

**Status:** draft, reworked from the Event Bazaar plan (organizers, applications, approve/reject) to **Bazaar Day**.
Nothing is applied to Supabase. The earlier design document `docs/proposals/EVENT_BAZAAR.md` (approved 2026-11-30) describes the
organizer model and is **superseded for the database by this plan**; the owner should confirm that before the document is
rewritten.

## 1. Concept

Marketplace Admin (staff) creates about four Bazaar Days a month. An **approved seller** with an **approved shop** can
**Claim your booth** on a published Bazaar Day until `claim_closes_at` and until the capacity is full. They can withdraw,
and claim again later. There are no organizers, no application, approve or reject step, and no live video. (The "about four
a month" is an operating habit, not a database rule.)

## 2. Two migrations (numbers 0015 and 0016, unchanged; files renamed)

| | Contents |
| --- | --- |
| **0015** `0015_bazaar_events.sql` | `bazaar_events` and `bazaar_event_status_history`; helpers `bazaar_actor_id`, `bazaar_actor_valid`, `bazaar_staff_actor`; guard and history triggers; RLS and policies; grants |
| **0016** `0016_event_booths_and_claims.sql` | `event_booths` and `event_booth_status_history`; guard and history triggers; capacity trigger on `bazaar_events`; `claim_bazaar_booth`, `withdraw_bazaar_booth`; RLS and policies; grants |

Removed from the previous draft: `event_organizers`, `event_tenant_applications`, their history tables, `event_actor_valid`,
the organizer and application guards and cascades, and their two reverse scripts (rewritten for the new objects). No new
migration number is used.

### Tables

- `bazaar_events`: `id` (`bzd_…`), `slug` UNIQUE, `name`, `theme`, `starts_at`, `ends_at`, `time_zone` (IANA, checked by the guard),
  `capacity` (> 0), `claim_closes_at` (NOT NULL, <= `starts_at`), `status` (`draft`/`published`/`cancelled`, text + CHECK like every
  status in this schema), `created_by` (the staff user; set by the trigger from the actor, never by the caller), `created_at`,
  `updated_at`. CHECK `ends_at > starts_at`.
- `event_booths`: `event_id`, `shop_id`, `status` (`claimed`/`withdrawn`), `claimed_at`. The key `(event_id, shop_id)` is the
  uniqueness rule (declared as the primary key, so the table has one index for it, not two). One row per shop per Bazaar Day:
  claiming again after a withdrawal updates the same row (`claimed_at` is renewed).
- `bazaar_event_status_history`, `event_booth_status_history`: written only by `SECURITY DEFINER` triggers, with the actor.

### Rules and where they are enforced

| Rule | Enforced by |
| --- | --- |
| Only staff create and change Bazaar Days | RLS policies (`bazaar_staff_actor()`) **and** `bazaar_events_guard` (actor must be an active admin with a `staff_role`); `vb_app` has column grants only |
| Transitions | `draft→published`, `draft→cancelled`, `published→cancelled`; `cancelled` is terminal; slug locked after publish |
| Only the shop's owner claims or withdraws, and the shop must be `approved` | `claim_bazaar_booth` / `withdraw_bazaar_booth` check `vbx.actor` = `shops.owner_id` and `shops.status = 'approved'` |
| Claim only for a `published` Bazaar Day before `claim_closes_at` | `claim_bazaar_booth` |
| Quota never exceeded | `claim_bazaar_booth` runs `SELECT … FOR UPDATE` on the event row, **then** counts booths with status `claimed`; the capacity can never be lowered below the claimed count (`bazaar_events_guard_capacity`, which runs while the UPDATE holds the same row lock) |
| Withdraw only for a `published` Bazaar Day that has not started | `withdraw_bazaar_booth` (a choice made in this draft; the brief did not say) |
| `vb_app` cannot write booths | no INSERT/UPDATE grant and no write policy on `event_booths`; only the two `SECURITY DEFINER` functions write |
| Function privileges | `REVOKE EXECUTE … FROM PUBLIC` on all 10 new functions; `vb_app` can execute only the 3 policy helpers and the 2 booth functions |

The API sets `vbx.actor` and `vbx.actor_type` (`staff` or `seller`) per transaction, from the authenticated session only
(the condition the owner set on 2026-11-30 still applies).

### Row level security

ON (not forced) for all four tables; the owner `vb_owner` is therefore not subject to the policies, which is what the
`SECURITY DEFINER` functions use. Draft Bazaar Days are visible to staff only; claimed booths to everyone; a seller also sees
their own withdrawn rows; both history tables are staff-only. Every policy is `TO vb_app`.

**Needs owner review:** `migration-sql-policy.ts` refused `CREATE POLICY` outright. This PR adds a narrow **policy v5**: only
`CREATE POLICY … ON voxbazaar.<table> … TO vb_app …` (exactly one role, never the default PUBLIC, expressions scanned like any
other statement), with tests in `migration-policy.test.ts`.

## 3. Reverse scripts

`docs/database/rollback/0016_event_booths_and_claims.down.sql.draft.txt` (refused while any booth exists) and
`…/0015_bazaar_events.down.sql.draft.txt` (refused while any Bazaar Day exists). They drop the functions, triggers, policies and
tables of their migration and delete the `schema_migrations` row.

## 4. Verification

- Offline: `bun test` in `apps/api` (policy checker, manifest, counts, RLS and `REVOKE EXECUTE` assertions).
- Real database: `docs/database/audit/tools/verify-bazaar-day.sh` builds a disposable cluster, applies 0001-0014 and fingerprints
  the catalog, applies 0015-0016 (**forward**), runs `apps/api/test/bazaar-day.integration.ts` (60 checks, including a
  deterministic two-session race on the last place and a 9-session stress claim, five rounds), checks that the reverse scripts
  refuse while data exists, runs them (**reverse**) and compares the catalog fingerprint with the 0014 state, applies 0015-0016
  again (**forward**), compares with the first forward, and repeats the 60 checks. It prints the server version first.
- Evidence output: `docs/database/proposals/bazaar-day/verification-output.txt`: **PostgreSQL 17.11** (Docker image `postgres:17.11`, started by the
  script with `VBX_PG_IMAGE=postgres:17.11`), 60/60 checks in both passes, reverse restores the exact 0014 catalog state, second forward equals the first.
  The same run on PostgreSQL 16.15 also passed 60/60 twice.

## 5. Rollout

See `docs/database/SUPABASE_DEV_ROLLOUT_0015_0016.md` (PR #122, updated for Bazaar Day). Nothing is applied without the owner's
written approval. Target: mid/late January 2027.
