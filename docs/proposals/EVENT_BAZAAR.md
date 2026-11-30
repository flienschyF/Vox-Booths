# Event Bazaar — design proposal

**Status:** design only, approved by Voxlumedia on 2026-11-30. Nothing in this document is built yet: no migrations, no API routes, no web pages. It exists so the DB team, the API/web implementers and Voxlumedia can agree on the shape before any code is written.

**Timeline:** not part of the 30 November delivery. Target mid to late January 2027, pending Voxlumedia's answers to the [open questions](#6-decisions-and-open-questions).

**Scope.** Organizers run physical maker events (markets, fairs, pop-ups). Members apply to become organizers, organizers publish events and take booth applications from tenants, and buyers see what is happening now and what is coming soon. Semiramis Bazaar remains out of scope.

**v1 events are free.** The owner decided on 2026-11-30 that booth fees are not in v1. No money moves through the Event Bazaar in v1, so there is no payment flow, no Stripe Connect work and no `event_fees` table to build. Fees stay designed as a [later conditional phase](#8-later-phase-booth-fees-not-in-v1).

**Not in this proposal:** booth fees and any payment (later phase), ticketing for attendees, maps or floor plans drawn to scale, on-site payments, and anything that would place a **seller's home address** in public. A **public** venue's street address is allowed in v1 under the rules in [§3](#venue-and-the-public-venue-confirmation).

---

## 1. Flow

```
member ──apply──▶ organizer application ──Marketplace Admin reviews──▶ organizer
                                                                          │
                                                                   creates event (draft)
                                                                          │
                                                                    publishes event
                                                                          │
                                                        opens tenant applications
                                                                          │
                       tenant applies ──▶ organizer accepts / rejects ──▶ accepted tenant
                                                                          │
                                                                   assigns booth
                                                                          │
                                       event appears as Coming soon, then Happening now
```

1. **Become an organizer.** Any signed-in member applies once. The application carries the organizing entity's public name, the contact email, the city and state they usually operate in, and a short description. Marketplace Admin approves or rejects with a reason the applicant sees. A seller account may also be an organizer; the two roles are independent.
2. **Create an event.** An approved organizer creates an event with a name, a start and end instant **each stored with its time zone**, and a public location: city and state, plus an optional public venue name and that venue's street address. Publishing an address requires the organizer to confirm "This is a public venue, not a private home". A seller's home address is still never shown anywhere (rule 7 in `CLAUDE.md`); see [§3](#venue-and-the-public-venue-confirmation). The creation timestamp is recorded automatically and is not settable by the client.
3. **Open applications.** The organizer opens tenant applications, with an optional closing date. Only a published event with applications open accepts new tenant applications.
4. **Accept or reject tenants.** A tenant application states what the tenant sells and, when the tenant has a VoxBazaar shop, links that shop. The organizer accepts or rejects; a rejection requires a reason the tenant sees.
5. **Assign booths.** The organizer gives each accepted tenant a booth code (for example `A-12`) and records what that tenant sells at this event. A booth code is unique within one event.
6. **Public listing.** The landing page shows **Happening now** (started, not yet ended) and **Coming soon** (starts within the next 60 days), computed from the stored instants, never from a client clock.

### Status vocabulary

| Thing | Statuses |
| --- | --- |
| Organizer application | `pending` → `approved` \| `rejected`; `approved` → `suspended` → `approved` |
| Event | `draft` → `published` → `cancelled`; `published` → `completed` |
| Tenant application | `pending` → `accepted` \| `rejected` \| `withdrawn`; `accepted` → `cancelled` |
| Booth assignment | `assigned` → `released` |

Every transition is validated in the database and recorded in history, exactly as `vendor_orders` does today (rule 9).

---

## 2. Roles and isolation

Rule 8 applies unchanged: one organizer can never read another organizer's data.

| Role | Sees | Never sees |
| --- | --- | --- |
| Buyer / public | Published events, their public location, and the accepted tenant list | Applications, rejection reasons, contact emails |
| Tenant (any member) | Only their own applications, with status and any reason | Other applicants to the same event, the organizer's notes |
| Organizer | Only their own events, and the applications and booths of those events | Other organizers' events and applicants |
| Marketplace Admin | Everything, with every write in the audit log | — |

**Enforcement.** As elsewhere in this codebase, authorization is in the REST layer and the ownership column is never writable by `vb_app` (`0004_runtime_privileges.sql` revokes such updates). Every organizer-scoped query filters on `organizer_id` server-side; an id in the URL is never trusted on its own. Applicant email addresses follow the `0014` audit-log rule and are masked in audit entries.

---

## 3. Data model proposal for the DB team

Eight tables, additive, in schema `voxbazaar`. Text ids with a prefix, as existing tables use (`evt_`, `org_`, `eta_`, `bth_`). `event_fees` is **not** part of v1; it is described in [§8](#8-later-phase-booth-fees-not-in-v1).

### Tables

| Table | Columns (abridged) | Notes |
| --- | --- | --- |
| `event_organizers` | `id`, `user_id` → `users(id)`, `public_name`, `contact_email`, `city`, `state`, `description`, `status`, `status_reason`, `created_at`, `reviewed_at` | One row per member who applied. `UNIQUE (user_id)`. `status` in (`pending`,`approved`,`rejected`,`suspended`) |
| `event_organizer_status_history` | `id` identity, `organizer_id`, `from_status`, `to_status`, `actor`, `actor_type`, `reason`, `recorded_at` | Same shape and actor rules as `order_status_history` |
| `events` | `id`, `organizer_id` → `event_organizers(id)`, `slug`, `name`, `description`, `starts_at timestamptz`, `ends_at timestamptz`, `time_zone text`, `city`, `state`, `venue_name`, `venue_address`, `public_venue_confirmed_at timestamptz`, `public_venue_confirmed_by text`, `status`, `status_reason`, `applications_open boolean`, `applications_close_at`, `capacity_booths int`, `created_at`, `updated_at` | `CHECK (ends_at > starts_at)`, `CHECK (state IN …)`, `CHECK (length(venue_name) <= 160)`, `CHECK (length(venue_address) <= 200)`, `UNIQUE (slug)`, plus the two venue checks below |
| `event_status_history` | as above, keyed by `event_id` | |
| `event_tenant_applications` | `id`, `event_id`, `applicant_user_id`, `shop_id` nullable → `shops(id)`, `sells_description`, `status`, `status_reason`, `created_at`, `decided_at` | `UNIQUE (event_id, applicant_user_id)` keeps one application per member per event |
| `event_tenant_application_history` | as above, keyed by `application_id` | |
| `event_booths` | `id`, `event_id`, `booth_code`, `application_id` nullable, `sells_description`, `status`, `assigned_at`, `released_at` | `UNIQUE (event_id, booth_code)`; `UNIQUE (event_id, application_id) WHERE status = 'assigned'` |
| `event_booth_status_history` | as above, keyed by `booth_id` | |

### Venue and the public-venue confirmation

The owner decided on 2026-11-30 that a **public** venue's street address may be shown: a hall, park, community centre or similar. A seller's home address is still never shown anywhere, and that rule is unchanged.

Two database checks keep the two apart, so the confirmation cannot be skipped by any client:

```sql
-- An address may exist only together with the venue name it belongs to.
CHECK (venue_address = '' OR venue_name <> '')
-- An address is only ever stored with a recorded confirmation.
CHECK ((venue_address = '') = (public_venue_confirmed_at IS NULL))
```

`public_venue_confirmed_at` and `public_venue_confirmed_by` record **who** confirmed and **when**, so the claim is attributable later. The confirmation is re-required whenever `venue_address` changes: the API clears both columns on any address edit, and the organizer must confirm again. A published event with an address and no confirmation is impossible by the check above.

Marketplace Admin can unpublish an event whose address breaks the rule — a home address, or an address that does not match the named venue — with `PATCH /api/admin/events/:id` setting `{ status: "draft" }` or `{ status: "cancelled" }` and a required reason. Unpublishing is an admin action in the audit log, and the event leaves every public listing immediately. The organizer sees the reason and can correct the address and confirm again.

This is a deliberate narrowing: **public venue address, confirmed and attributable, admin-revocable.** It is not a general permission to store street addresses.

### Time zone

`starts_at` and `ends_at` are `timestamptz`, so the instant is unambiguous. `time_zone` holds the IANA name (`America/New_York`) because the organizer's intent — "Saturday 9am local" — must survive a DST change and must be displayed in the event's own zone, not the viewer's. Both are needed: the instant for ordering and the zone for display.

### Transitions, indexes, retention

- **Transitions** are enforced by a `BEFORE UPDATE` trigger per table, in the style of `vendor_orders_check_transition()`, and each writes its history row from transaction-local `vbx.actor` / `vbx.actor_type` settings. `vb_app` gets `SELECT` on the history tables and no `INSERT`, `UPDATE` or `DELETE`, so history cannot be rewritten by the API.
- **Indexes:** `events (status, starts_at)` for the landing page; `events (organizer_id, created_at DESC)`; `event_tenant_applications (event_id, status)`; `event_tenant_applications (applicant_user_id, created_at DESC)`; `event_booths (event_id, booth_code)`; one `(…_id, id)` index per history table.
- **Retention:** events and their applications are business records and are kept. A `completed` or `cancelled` event older than 24 months may be archived; history rows are never deleted while the parent exists. A rejected organizer application keeps its reason but its free-text description is cleared after 12 months.

### Money in v1

None. v1 events are free, so no table in this section holds an amount and no payment provider is involved. If an amount is ever added, it is integer cents and backend-only (rules 1 and 2); see [§8](#8-later-phase-booth-fees-not-in-v1).

---

## 4. API routes

Conventions follow `docs/API_CONTRACT.md`: success `{ "data": …, "meta": { … } }` with `total` in `meta` for lists, error `{ "error": { "code", "message", "details?" } }`, and status codes 401 unauthenticated · 403 wrong role · 404 · 409 status-flow conflict · 422 validation · 429 rate limit. All timestamps are ISO 8601 with offset. All money fields end in `Cents`.

### Public

| Method | Path | Returns |
| --- | --- | --- |
| `GET` | `/api/events` | Published events. `?when=now\|soon`, `?state=`, `?page=`. Each: `{ id, slug, name, startsAt, endsAt, timeZone, city, state, stateName, venueName, venueAddress, boothCount, organizer: { publicName } }` |
| `GET` | `/api/events/:slug` | One published event plus `tenants: [{ shopSlug?, shopName?, sellsDescription, boothCode }]` |

A `draft`, `cancelled` or unpublished event returns 404 to the public, never 403: a 403 would confirm that it exists.

### Member

| Method | Path | Role | Notes |
| --- | --- | --- | --- |
| `POST` | `/api/events/organizer-applications` | member | Body `{ publicName, contactEmail, city, state, description }`. 409 `ALREADY_APPLIED` if one exists |
| `GET` | `/api/events/organizer-applications/me` | member | Own application, or 404 |
| `POST` | `/api/events/:slug/applications` | member | Body `{ sellsDescription, shopId? }`. 409 `APPLICATIONS_CLOSED`, 409 `ALREADY_APPLIED`, 422 on a `shopId` the caller does not own |
| `GET` | `/api/events/my-applications` | member | Own applications only |
| `PATCH` | `/api/events/my-applications/:id` | member | `{ status: "withdrawn" }` only |

### Organizer (`/api/organizer/*`, scoped to the caller's own events server-side)

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/organizer/events` | Own events, any status |
| `POST` | `/api/organizer/events` | `{ name, description, startsAt, endsAt, timeZone, city, state, venueName?, venueAddress?, publicVenueConfirmed? }`. 422 on `ends_at <= starts_at`, an unknown time zone or a non-US state. Sending `venueAddress` without `publicVenueConfirmed: true` is 422 `PUBLIC_VENUE_CONFIRMATION_REQUIRED`; sending it without `venueName` is 422 |
| `PUT` | `/api/organizer/events/:id` | Same body. Changing `venueAddress` requires `publicVenueConfirmed: true` again, and the stored confirmation is replaced. 409 `EVENT_NOT_EDITABLE` once `completed` or `cancelled` |
| `PATCH` | `/api/organizer/events/:id` | `{ status }` or `{ applicationsOpen, applicationsCloseAt? }`. 409 `INVALID_TRANSITION` |
| `GET` | `/api/organizer/events/:id/applications` | `?status=`. Applicant name and what they sell; the contact email only for accepted applicants |
| `PATCH` | `/api/organizer/events/:id/applications/:applicationId` | `{ status: "accepted" \| "rejected", reason? }`. 422 `REASON_REQUIRED` on reject |
| `GET` | `/api/organizer/events/:id/booths` | Booths of that event |
| `POST` | `/api/organizer/events/:id/booths` | `{ boothCode, applicationId, sellsDescription }`. 409 `BOOTH_TAKEN` on a duplicate code, 409 `CAPACITY_REACHED` if capacity is set and full |
| `PATCH` | `/api/organizer/events/:id/booths/:boothId` | `{ status: "released" }` or `{ boothCode, sellsDescription }` |

Every one of these returns **404** for an event the caller does not own, so an organizer cannot probe for another organizer's event ids.

### Marketplace Admin (`admin`; every write audited)

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/admin/event-organizers` | `?status=`, `?q=` |
| `PATCH` | `/api/admin/event-organizers/:id` | `{ status, reason? }`. Needs the bound staff token in `x-staff-token`, like other staff writes. 422 `REASON_REQUIRED` on reject or suspend |
| `GET` | `/api/admin/events` | All events, any status, `?organizerId=`, `?status=` |
| `PATCH` | `/api/admin/events/:id` | `{ status, reason }` — **unpublish** (`status: "draft"`) or cancel an event that breaks the rules, for example a venue address that is really a private home. `reason` is required and the organizer sees it; the event leaves every public listing at once |

---

## 5. Web pages

Official UI terms from the brief are used as they are, and no new term is invented for an existing concept. The organizer area is **Event Organizer Dashboard** and the public area is **Event Bazaar**. Both are **pending Voxlumedia sign-off** (open question 1): neither appears in the PDF's term list, so they are working names until confirmed. Nothing else in this proposal depends on which names are chosen.

| Page | Route | Who |
| --- | --- | --- |
| Event Bazaar landing, with Happening now and Coming soon | `/events` | Public |
| Event detail, with the tenant list and an Apply for a Booth action | `/events/[slug]` | Public |
| Apply to organize | `/events/organize` | Member |
| My booth applications | `/studio/event-applications` or in My Orders if Voxlumedia prefers | Member |
| Event Organizer Dashboard: events, applications, booths | `/organizer` | Organizer |
| Marketplace Admin → Event Organizers and Events | `/admin/event-organizers`, `/admin/events` | Admin |

The event form carries the public-venue confirmation as an explicit checkbox next to the address field, labelled **"This is a public venue, not a private home"**. It is unchecked by default, it is required before an address can be saved, and editing the address clears it so the organizer confirms again. The form also states that the address appears publicly.

Conventions: Tailwind utilities on the existing tokens (`--vb-blue #1B63E0`, `--vb-text #142033`, Inter body, Fraunces headings), new files as `.tsx`, and no browser storage read during render. Each page must work at phone, tablet and desktop widths: the landing page is a single column of event cards on a phone and a two- or three-column grid above `md`; the booth table in the organizer dashboard becomes a card list below `md`, because a 5-column table is unreadable at 375px. Dates always show the event's own time zone with its abbreviation, so "9:00 AM EST" is never silently re-rendered in the viewer's zone.

---

## 6. Decisions and open questions

### Owner decisions (30 Nov 2026)

Voxlumedia approved the Event Bazaar feature itself. The four points below are the product owner's decisions on how it is built; they are not Voxlumedia approvals.

| # | Decision |
| --- | --- |
| 1 | **Booth fees are not in v1.** v1 events are free. Fees stay a later conditional phase ([§8](#8-later-phase-booth-fees-not-in-v1)) |
| 2 | **Public venue street addresses are allowed**, with the required organizer confirmation and admin unpublishing in [§3](#venue-and-the-public-venue-confirmation). A seller's home address is still never shown anywhere |
| 3 | **404, not 403**, for an event the caller does not own, so organizer event ids cannot be probed |
| 4 | **"Event Bazaar" and "Event Organizer Dashboard" are working names**, carried as pending Voxlumedia sign-off (open question 1) rather than treated as settled |

### Still open

These block only the parts named.

1. **Terms — pending sign-off.** Do "Event Bazaar" and "Event Organizer Dashboard" become official UI terms? Working names until confirmed. *Blocks: final UI copy, not the build.*
2. **Capacity.** Is a booth count a hard limit the API enforces, or guidance for the organizer? Should applications close automatically when it is reached? *Blocks: booth assignment.*
3. **Check-in.** Is on-the-day attendance tracking in scope? If so, tenant check-in only, or attendees too? This is the one item here that could grow without limit. *Blocks: nothing in v1; it is additional scope.*
4. **Who may organize?** Any member, approved sellers only, or invitation only? *Blocks: organizer applications.*

### For Voxlumedia and their tax advisor, before any fee work

Carried over from the fee decision, to be answered before [§8](#8-later-phase-booth-fees-not-in-v1) is scheduled:

- **Is a booth fee within marketplace facilitator rules?** A booth fee is payment for a *service* (space at an event), not a retail sale of goods, so the facilitator treatment the rest of the platform relies on may not apply. This is a question for a tax advisor, not an engineering decision.
- **Who is the seller of record** for that service: VoxBazaar or the organizer? This determines who owes any tax and who issues the receipt.
- **Does taking a cut of booth fees change VoxBazaar's own tax position** in states where it already collects as a facilitator?
- **Would fees require new registrations** in states where VoxBazaar has no current obligation?

## 7. Estimate per part

Rough, for one developer, excluding review and Voxlumedia's answers. Database work depends on the DB team's own apply process. **Target: mid to late January 2027**; this is not part of the 30 November delivery.

| Part | Estimate | Depends on |
| --- | --- | --- |
| Migrations: 8 tables, triggers, grants, indexes, venue checks | 3–4 days | Open 4 |
| Organizer applications end to end, with admin review | 2–3 days | Migrations |
| Event CRUD and publishing, with time-zone handling | 3–4 days | Migrations |
| Public-venue confirmation: checks, API rules, form, admin unpublish | 1–2 days | Events |
| Tenant applications, accept and reject | 2–3 days | Events |
| Booth assignment | 2 days | Open 2 |
| Public Event Bazaar pages, responsive | 3–4 days | Events |
| Organizer Dashboard | 4–5 days | All of the above |
| Marketplace Admin screens, including unpublish | 2 days | Organizer applications |
| Tests: isolation, transitions, time zones, venue privacy | 3–4 days | Spread across the above |
| **v1 total (free events)** | **25–34 days** | |
| Later phase: booth fees ([§8](#8-later-phase-booth-fees-not-in-v1)) | 8–12 days, **not estimable until the tax questions are answered** | Tax advice |
| Check-in, if in scope | 3–5 days | Open 3 |

The isolation and venue-privacy tests are not padding: an organizer reading another organizer's applicant list, or an event publishing a private home as its venue, are the two failures that would matter most here.

---

## 8. Later phase: booth fees (not in v1)

The owner decided on 2026-11-30 that v1 events are free. This section is kept so the v1 schema does not have to change when fees arrive, and so nobody builds it by accident. **Nothing here is scheduled or approved for implementation.**

Preconditions, all of them: the tax questions in [§6](#for-voxlumedia-and-their-tax-advisor-before-any-fee-work) answered by Voxlumedia's tax advisor; a Voxlumedia decision on who sets the amount and what VoxBazaar's cut is; and a refund policy for a cancelled event, a withdrawn tenant and a late withdrawal.

Shape, when it happens:

| Table | Columns (abridged) |
| --- | --- |
| `event_fees` | `id`, `event_id`, `application_id`, `amount_cents integer NOT NULL CHECK (amount_cents >= 0)`, `currency` fixed `USD`, `status`, `stripe_payment_intent_id`, `created_at` |
| `event_fee_status_history` | the usual history shape, keyed by `fee_id` |

Rules that would apply unchanged: integer cents only, never floats (rule 1); every amount, fee and tax computed on the backend with the frontend only displaying it (rule 2); Stripe Connect with separate charges and transfers, never pooled funds paid out by hand (rule 4); and tax designed in from the start (rule 5), which is exactly what the tax questions are about. Per `CLAUDE.md`, payment and tax changes need tests.

Because v1 adds no amount column anywhere, adding this phase later is additive: new tables, no change to `events`, `event_tenant_applications` or `event_booths`.
