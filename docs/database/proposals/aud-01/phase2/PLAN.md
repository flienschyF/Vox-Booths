# AUD-01b (phase 2): remaining privileged staff actions — scope, priority and plan

Status: **plan only** (owner decision 2026-11-14: high priority; planning in parallel with backend alignment; implementation only after coordinated function contracts and independent testing). No SQL draft, no API change, no hosted change.

## 1. Evidence: what `vb_app` can still do after 0008–0011

The probes in [`probes.sql`](probes.sql.draft.txt) ran as `vb_app` on a disposable replica at state 0011, in one transaction that was rolled back. **Every probe succeeded** ([`probes-result-0011.txt`](probes-result-0011.txt)):

| Probe | Direct write by `vb_app`, no staff session | Why it matters |
| --- | --- | --- |
| P2-01 | set a product to `removed` with a moderation reason | moderation decisions can be forged |
| P2-02 | **republish a removed listing and feature it** | the API's `status <> 'removed'` rule is not enforced by the database; a prohibited listing can come back |
| P2-03 | **set `platformFeeRate` to 0** | changes money: platform fee on every new order |
| P2-04 | write an audit entry under a staff member's email | the audit log cannot prove who did what |
| P2-05 / P2-06 | create a report already `dismissed`; reopen or close reports | moderation queue can be hidden |
| P2-07 / P2-08 | create or deactivate categories | catalog integrity |

The same pattern exists, by code reading, for review moderation (`UPDATE reviews SET status`) and for refunds (`INSERT INTO refunds`).

## 2. Inventory and target design

Permissions are those of `packages/shared` `PERMISSIONS`. "Function" means a SECURITY DEFINER function that starts with `staff_actor(p_session_token, '<permission>')`, exactly like `review_shop`. The staff-function verifier then covers it automatically once it is added to the reviewed list.

| # | Staff action (API route) | Permission (roles) | Direct writes today | Phase-2 function | Then revoke from `vb_app` / guard | Non-staff writers to keep working |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Settings (`PUT /api/admin/settings`) | `settings:manage` (Super Admin) | `INSERT … ON CONFLICT` / `UPDATE settings.value` | `update_setting(token, key, value)`. It validates in the database: known keys only; `platformFeeRate` 0–0.3; `foundingQuota` a whole number ≥ 0 | INSERT and UPDATE on `settings` | none |
| 2 | Product moderation (`PATCH /api/admin/products/:id`) | `products:moderate` (Super Admin, Moderator) | `products.status`, `moderation_reason`, `featured` | `moderate_product(token, product_id, status, reason, featured)`. A reason is required for `removed` | UPDATE of `moderation_reason` and `featured`. A trigger: only the owner role may set or leave status `removed`. Column-restricted INSERT without `featured` and `moderation_reason` | seller create, edit, publish/unpublish (`draft`/`published`), archive; stock changes at checkout |
| 3 | Refunds (`POST /api/admin/orders/:id/refunds`) | `orders:refund` (Super Admin, Support) | `INSERT refunds` (cap enforced by the 0007 trigger) | `authorize_staff_refund(token, vendor_order_id, amount, reason)` returns a one-time authorization; the refund row is recorded against it after the provider call | INSERT on `refunds` once the other two writers have their own path | **seller cancellation** (`seller_cancel`) and the payment/webhook path: needs the payments design. Stripe activation is not authorized, so this item is designed now and implemented with the payments work |
| 4 | Audit log | all | `INSERT audit_log (actor, action)` with any actor | none needed for staff actions (the functions write their own entries) | add `recorded_by` (default `current_user`, not writable by `vb_app`), so entries written by `vb_app` are distinguishable from entries written by staff functions. INSERT of `actor`, `action` stays for seller and buyer events | seller and buyer events written by the API |
| 5 | Review moderation (`PATCH /api/admin/reviews/:id`) | `reports:manage` (Super Admin, Moderator) | `reviews.status` | `moderate_review(token, review_id, status, reason)` | UPDATE of `status`; INSERT without `status` | buyer review insert; seller reply (`reply` stays writable) |
| 6 | Reports (`PATCH /api/admin/reports/:id`) | `reports:manage` | `reports.status`, `note` | `resolve_report(token, report_id, status, note)` | UPDATE of `status`, `note`; INSERT without `status`, `note` | anyone filing a report |
| 7 | Categories (`POST`, `PATCH /api/admin/categories`) | `categories:manage` (Super Admin) | INSERT; UPDATE of `name`, `image`, `position`, `active` | `create_category(token, …)`, `update_category(token, …)`; the food-category rule is checked in the database too | INSERT and UPDATE on `categories` | none |

**Related, outside AUD-01b** (payments track; listed so nothing is lost):
- `vb_app` can update `orders.payment` and `payout_accounts.status` directly. A forged "paid" status or a self-activated payout account is a payment-integrity question, tied to the Stripe webhook design.
- Recommendation: the same pattern (webhook-verified function, then revocation), decided together with Stripe activation.

## 3. Priority

| Priority | Items | Reason |
| --- | --- | --- |
| **P1: before final security acceptance** | 1 Settings, 2 Product moderation, 4 Audit provenance | money (fee), prohibited listings, and the evidence trail every other control relies on. Small and self-contained; no external dependency |
| **P1, design now, build with payments** | 3 Refunds | money; shares the refund service with seller cancellation and webhooks |
| **P2: before public deployment** | 5 Reviews, 6 Reports | trust and safety; low money impact |
| **P3** | 7 Categories | catalog integrity; Super Admin only |

## 4. Delivery plan (same pattern as 0008/0010)

1. **Contracts first.** For each function: signature, returns, error codes → HTTP, and audit text, added to `BACKEND_COORDINATION.md` and reviewed by the backend before any SQL is written.
2. **Additive candidate** (working label P2-A): functions plus the audit `recorded_by` column; nothing revoked, so today's API keeps working. Tests: positive per role, wrong role, forged and plain tokens, reason rules, and the legacy-statement control (as C07).
3. **API release** behind a flag, using the functions.
4. **Revocation candidate** (working label P2-B): the column revocations and the products status trigger. Tests: every probe in `probes.sql` must fail; the seller and buyer flows in the table must still pass (as P14). Privilege allow-list and verifier updated, with negative control.
5. Rollback drafts for both, same rules as 0008–0011.

**Numbering.** Numbers are given only at promotion, in the order the owner approves (0012 is reserved for Option B if accepted). One sequence; no parallel branch takes these numbers.

**Estimate (database side).** P1 items (1, 2, 4): two to three working days for the drafts and tests, after contract agreement. Items 5–7: one to two days more. Refunds: after the payments design.

## 5. Decisions needed from the owner

1. Confirm the priority order above, in particular that items 1, 2 and 4 come **before** final security acceptance.
2. Refunds: agree to design them with the payments work (Stripe activation stays unauthorized), rather than as a staff-only function now.
3. Audit provenance: accept the `recorded_by` approach (the API keeps writing seller and buyer events, but cannot impersonate staff entries), or require all audit writes through functions.
4. Products: confirm that a seller may only switch between `draft` and `published`, and that only moderation can set or clear `removed`.
