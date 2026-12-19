# Proposal for migration 0019 (document only, no final SQL)

Status: **PROPOSAL**. Nothing here is applied, and no migration file is added. The numbering rules are in
`docs/database/migrations/NUMBERING.md`. A hosted step needs a fresh owner decision (see the trust policy PR note).

0019 would carry two independent, additive changes. They can ship together or as 0019 and 0020; the grouping is the owner's
call. Both are backwards compatible: existing rows and API responses do not change until the API starts writing the columns.

## A. `bazaar_events.description` and `bazaar_events.cancel_reason`

Why: `docs/API_CONTRACT.md` ("Known gaps") says the API always returns `description: ''` and `cancelReason: null`, ignores
`description` on write, and keeps the cancel reason only in the audit log. The Marketplace Admin form has no description field
and points staff to the Audit log for the reason.

Columns (shape only):

| Column | Type | Rule |
| --- | --- | --- |
| `description` | `text NOT NULL DEFAULT ''` | `CHECK (char_length(description) <= 2000)` |
| `cancel_reason` | `text NULL` | `CHECK (char_length(cancel_reason) BETWEEN 1 AND 500)` when not null |

Cross-rule (one `CHECK`): `cancel_reason IS NOT NULL` only when `status = 'cancelled'`, and a cancelled day must have one
(`(status = 'cancelled') = (cancel_reason IS NOT NULL)`). The existing rows already cancelled have no reason in the table, so
the check cannot be added as is: either leave the second half out, or add the constraint `NOT VALID` and backfill from the
audit log by a separate reviewed step. Recommendation: enforce only "reason only when cancelled" and let the API require the
reason on new cancellations (it already asks for one).

Guard trigger (`bazaar_events_guard`, 0015) changes: `description` stays editable by staff until the day is cancelled (the
existing "cancelled is terminal" rule covers it). `cancel_reason` may be set only in the same UPDATE that moves the status to
`cancelled`, and never changed afterwards. The status history row written by `bazaar_events_record_status` could also carry the
reason; that needs a nullable `reason` column on `bazaar_event_status_history` and is optional (the audit log stays the
source until then).

Grant plan for `vb_app` (column level, like 0015):

- `GRANT INSERT (description) ON voxbazaar.bazaar_events TO vb_app;`
- `GRANT UPDATE (description, cancel_reason) ON voxbazaar.bazaar_events TO vb_app;`
- SELECT already covers the new columns (table-level SELECT in 0015).
- Nothing for `anon`, `authenticated`, PUBLIC or `vb_mailer`.

RLS: no new policy. The existing four policies of 0015 apply per row, and the guard trigger already restricts writes to
active staff. The public Bazaar Day detail must keep reading through the API, which should return `description` and omit
`cancel_reason` on published days (a cancelled day is shown with its reason only if the product owner wants buyers to see it;
open question 1).

## B. Review photos (WP8)

Why: reviews have text and a rating only (`reviews`: `body`, `rating`, `reply`, `status`). WP8 wants buyers to attach photos.

Column (shape only): `reviews.photos jsonb NOT NULL DEFAULT '[]'`, the same representation as `products.images`.

Limits enforced in the database as a safety net (the API validates first and returns 422):

- `jsonb_typeof(photos) = 'array'`;
- `jsonb_array_length(photos) <= 5` (proposal: 5);
- each element is a string of at most 300 characters (checked by a small `IMMUTABLE` helper function or by
  `NOT EXISTS (SELECT 1 FROM jsonb_array_elements(photos) e WHERE jsonb_typeof(e) <> 'string' OR length(e #>> '{}') > 300)`;
  a subquery cannot sit in a `CHECK`, so a helper function is needed; it must be `IMMUTABLE`, `REVOKE EXECUTE ... FROM PUBLIC`
  and covered by the migration policy checker);
- `pg_column_size(photos) <= 4096` as the size bound.

Size of the photo files themselves is not a database matter: files are uploaded to VoxBooths storage and limited by the
upload route (same media rules as listing photos, `isAllowedMediaUrl`; links to other sites are refused). The column stores only
those storage URLs.

Grant plan for `vb_app`: the review INSERT path currently relies on the privileges set in 0001/0004 (table-level on `reviews`
for the buyer route; `UPDATE (reply, status)` for the seller reply and staff removal). To be confirmed before writing the SQL: whether
`vb_app` has table-level INSERT on `reviews` (then `photos` is covered with no new grant) or a column list (then add
`GRANT INSERT (photos)`). Photos are written at creation only: **no UPDATE grant on `photos`**. Staff removal of a single
photo is a moderation case (open question 2); until decided, moderation removes the whole review (`status = 'removed'`).

RLS: `reviews` is not row-protected today, like the other member-owned tables of 0001; no new policy is proposed. The privacy
point is that photos are public once the review is published: the API must return them only for `status = 'published'`.

## Reverse plan

Drafts, same pattern as 0015 to 0018, to be written with the SQL: `0019_….down.sql.draft.txt` refuses unless 0019 is the latest
applied migration; refuses while data exists (any non-empty `description`, any `cancel_reason`, any non-empty `photos`);
revokes the `vb_app` column grants; drops the constraints, any helper function and the columns; deletes the
`schema_migrations` row. Data loss warning in the header: the cancel reasons and photo links only exist in these columns once the
API writes them. Rehearse like `rehearse-reverse-0017-0018.sh`: build to the previous migration, dump, apply 0019, reverse,
dump equals, apply again, run the integration checks.

## Impact on the API and the contract

| Area | Change |
| --- | --- |
| `GET /api/bazaar-days`, `/api/bazaar-days/:slug`, `/api/admin/bazaar-days*` | return the stored `description` (still `''` for existing rows) and, for staff and cancelled days, `cancelReason` |
| `POST/PUT /api/admin/bazaar-days` | `description` (≤ 2000) is validated and stored instead of ignored |
| `PATCH /api/admin/bazaar-days/:id` | `{ status: 'cancelled', reason }` writes `cancel_reason` in the same statement as the status |
| Review create route | optional `photos: string[]` (≤ 5, uploaded URLs only); reviews GET returns `photos` (`[]` for old rows) |
| Web | Marketplace Admin gets a description field and shows the cancel reason on the day; review form gets a photo picker. Both are optional and additive |
| Mobile | unchanged fields stay stable; new fields are additive |

`docs/API_CONTRACT.md` and its "Known gaps" paragraph are updated in the PR that adds the SQL, not here. All changes are
additive; no existing path or field name moves.

## Verification plan

1. Offline: migration policy checker accepts the SQL (no DROP, no broad grant); counts in the offline tests are updated.
2. Local PostgreSQL 17.11: forward, reverse, forward again with identical schema dumps; grants review in the style of
   `review-grants-0017-0018.sh`; integration checks for the new columns, including the cancel-reason rule and the photo limits.
3. Review digest with `migrate-hosted.ts --dry-run` and `manifest.json` match for 19 migrations.
4. Hosted: only with a new owner decision; nothing is planned here.

## Open questions for the owner

1. Should buyers see the cancel reason of a cancelled Bazaar Day, or staff only?
2. Photo moderation: remove a single photo, or only the whole review?
3. Photo count limit (proposal 5) and whether verified purchase is required (it already is: `vendor_order_id`).
4. One migration (0019) or two (0019 events, 0020 reviews)?
