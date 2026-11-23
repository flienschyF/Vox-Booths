# Stripe Tax integration plan

**Status:** proposal. No code, keys or calls to Stripe are part of this document. **Date:** 2026-11-23. **Base:** `main` at `9c41707`.
**Sources:** `CLAUDE.md` (rules 1, 2, 4 and 5); `docs/VoxBazaar-Project-brief  (1).md` (§6.5 marketplace facilitator; §7 "Pajak: Stripe Tax"; §9 two reviewers for tax; §10 sprint 6; §14 tax advice before the first real transaction); `apps/api/src/lib/quote.ts`, `settings-defaults.ts`, `refunds.ts`, `stripe-test-config.ts`, `stripe-payment-profile.ts`; `apps/api/src/routes/orders.ts`, `admin.ts`; migrations 0006 and 0007; `docs/SHIPPO_INTEGRATION_PLAN.md` (#89).

Statements about Stripe Tax's API are marked **(verify)**. They must be checked against Stripe's current documentation, and against the API version the repository pins (`2026-10-28.endive`, `stripe-test-config.ts`), before implementation. **This is an engineering plan, not tax advice.** Registration, taxability and filing decisions belong to the owner and a US tax advisor (brief §14).

## 1. Today, on `main`

| Area | Behaviour |
| --- | --- |
| Rates | `settings.fallbackTaxRates`: one flat rate per state for 12 states (VA, MD, DC, NC, PA, VT, TX, NY, CA, TN, OR = 0, ME). Staff can edit them in settings. |
| Calculation | `lib/quote.ts`, per shop (vendor order): `taxCents = Math.round((subtotalCents + shippingCents) × rate)`. The rate is the state's table entry, **or 0.06 for any state not in the table**. With no state given, tax is 0 and the quote says `taxEstimated: true`. Local, county and city taxes are ignored. |
| Storage | `orders.tax_cents` and `vendor_orders.tax_cents`. 0007 checks `total = items + shipping + tax` per order and that vendor orders add up. `order_items` (0006) has no tax per line. |
| Payout | 0007: `payout_cents = subtotal + shipping − platform fee`. **Tax is never part of the seller payout.** It stays with the platform, which collects as marketplace facilitator (CLAUDE.md rule 5). |
| Payment | One PaymentIntent for `orders.total_cents` (including tax), on the platform account, with `transfer_group = order id`. Separate charges and transfers (rule 4). |
| Refunds | A refund amount is capped at `subtotal + shipping + tax` per vendor order (0007 trigger). It isn't split into goods, shipping and tax. |
| Reporting | `/api/admin/finance` shows total tax collected. There is no breakdown by state or jurisdiction and no tax refunds. |
| Stripe lock | `assertStripeTestConfig` (#59) accepts only `sk_test_`/`rk_test_` keys and a verified test bundle. `PAYMENT_SAFETY_ENABLED` gates real payment calls. |

**Done (#91, merged 2026-11-23):** AK, DE, MT and NH are now in `fallbackTaxRates` at 0 (OR was already 0), with tests. Other states not in the table still get the interim 6% until Stripe Tax lands.

**Finding to fix independently (PR 0):** the `?? 0.06` default charges 6% in every state not in the table. That includes states with **no state sales tax**: Alaska, Delaware, Montana and New Hampshire (and Oregon, which is listed as 0). Until Stripe Tax lands, the fallback should be 0 for unlisted states, or checkout should be refused there, per the owner's decision. It's a small change with no Stripe dependency.

## 2. Scope

**In scope:**
1. **Stripe Tax calculation per VendorOrder** at quote and at order creation. This replaces the flat table where Stripe Tax is enabled. Each vendor order (one shop) gets its own calculation: its lines, its shipping charge, the buyer's address, and the shop as the shipping origin **(verify** how Stripe Tax takes the ship-from address for marketplace sales**)**.
2. **Tax recorded per line** (`order_items`) and for shipping per vendor order, with the jurisdiction breakdown kept for reporting.
3. **Shipping taxability by state:** shipping is sent as its own taxable component with a shipping tax code, and Stripe Tax applies each state's rules **(verify** the shipping tax code and the `shipping_cost` handling**)**. This works for both flat-rate and Shippo live-rate shipping (#89).
4. **Fallback when Stripe Tax is unavailable.** This is an **owner decision** (§2.1).
5. **Refunds reverse tax proportionally:** a refund on a vendor order is split into goods, shipping and tax in proportion to what was charged, using integer cents with a largest-remainder rule. The tax part is reported to Stripe Tax as a reversal **(verify** partial reversals**)**.
6. **Reporting by state** for the owner's filing (Stripe Tax reports plus our own per-state totals).

**Out of scope:**
- filing and remitting returns (owner or tax advisor; Stripe's filing options **(verify)**);
- international tax and VAT;
- tax-exempt buyers or resale certificates;
- seller-level tax (sellers don't collect: the marketplace does).

### 2.1 Owner decision: what happens when Stripe Tax can't answer

| Option | Behaviour | Risk |
| --- | --- | --- |
| **A. Block (recommended for registered states)** | Quote and order return 503 `TAX_UNAVAILABLE` for destinations in states where VoxBazaar is registered. The bag is kept and the buyer retries. | Lost sales during a Stripe outage. Never under-collects where VoxBazaar must collect. |
| **B. Fallback table** | Use the reviewed state table, mark the vendor order `tax_source = 'fallback'`, and reconcile later. | Under- or over-collection (no local rates). The difference is a VoxBazaar cost or a refund to the buyer. |
| **C. Hybrid** | A in registered states, B (or 0) elsewhere. | Needs the registration list to be accurate. |

## 3. Data model (proposed migration for the Database team, not applied)

**Numbering:** #84 uses 0008–0013, and the Shippo plan (#89) proposes 0014. This plan proposes **0015** (`0015_stripe_tax`). If Shippo slips or is reordered, the DB team assigns the next free number. Nothing here is applied. Money is integer cents throughout, and money columns change only through reviewed `SECURITY DEFINER` functions.

| Table / change | Purpose and key columns |
| --- | --- |
| `products.tax_code` | Stripe product tax code (text, nullable; `NULL` = the category default). Validated against an allow-list kept in settings or a table. |
| `categories.tax_code` | Default tax code per category, set by staff. |
| `vendor_orders` | New: `tax_source` (`'stripe'`, `'fallback'` or `'none'`), `tax_calculation_id` (Stripe calculation id), `tax_transaction_id` (nullable until payment succeeds), `shipping_tax_cents int NOT NULL DEFAULT 0`. A check: `shipping_tax_cents ≤ tax_cents`. |
| `order_items` | New: `tax_cents int NOT NULL DEFAULT 0 CHECK (≥ 0)`, `tax_code`. A check (by trigger, like 0006's subtotal check): the lines' `tax_cents` plus `shipping_tax_cents` equals `vendor_orders.tax_cents` for Stripe-calculated vendor orders. |
| `tax_jurisdiction_lines` | Breakdown for reporting: `vendor_order_id`, `line_no` (nullable for shipping), `state`, `jurisdiction_type` (state, county, city, district), `jurisdiction_name`, `rate_bps` (basis points, integer), `taxable_cents`, `tax_cents`. |
| `tax_quotes` | Quote-time calculations reused at order creation: `id`, `shop_id`, `context_hash` (address, lines, shipping, tax codes), `stripe_calculation_id`, `tax_cents`, `expires_at` **(verify** calculation expiry**)**, `consumed_by_vendor_order_id` (unique). |
| `refunds` | New: `goods_cents`, `shipping_cents`, `tax_cents` (each ≥ 0, summing to `amount_cents`), `tax_reversal_id`. The 0007 cap stays. A new check keeps the sum of refunded tax at or below `vendor_orders.tax_cents`. |
| `tax_transaction_operations` | Durable outbox for "create tax transaction" and "create reversal" calls: idempotency key, state (`pending`, `sent`, `confirmed`, `failed`), attempts, the Stripe id. This follows the pattern of `seller_transfer_operations`, so a lost response is reconciled, never duplicated. |
| `settings.fallbackTaxRates` | Kept for option B and C. It is reviewed, versioned in the audit log. AK, DE, MT and NH are at 0 since #91. Other states not listed still default to 6% in the interim. |

**0007 stays unchanged:** `payout_cents` never includes tax.

## 4. API (additive only; existing paths and fields unchanged)

In the `docs/API_CONTRACT.md` format.

| Method | Path | Change |
| --- | --- | --- |
| POST | `/api/checkout/quote` | **Request (optional):** `destination.line1`, `destination.city` (a full address gives accurate local rates; state and ZIP alone may be an estimate **(verify** Stripe's minimum address**)**). **Response:** each `shops[]` entry adds `taxSource`, `shippingTaxCents`, `items[].taxCents`, and `taxQuoteId` (when Stripe). The existing `taxCents`, `taxEstimated` and `taxRegion` keep their meaning. |
| POST | `/api/orders` | No new request field (the server finds the matching `tax_quotes` row by context hash). **New errors:** 409 `TAX_CHANGED`, when recalculated tax differs from the quote the buyer saw (the client re-quotes); 503 `TAX_UNAVAILABLE`, under option A or C. The response's `vendorOrders[]` adds `taxSource`, `shippingTaxCents`, `items[].taxCents`. |
| GET | `/api/orders/:id`, `/api/orders` | Same additions; `refunds[]` adds `taxCents`. |
| POST | `/api/admin/orders/:id/refunds` | Request unchanged (`amountCents`). The response's `refunds[]` shows the goods, shipping and tax split. |
| GET / PATCH | `/api/admin/categories` | Adds `taxCode` (staff with `categories:manage`). |
| PUT | `/api/seller/products/:id` | Adds optional `taxCode` from the allow-list. 422 for an unknown code. |
| GET | `/api/admin/tax/report?from=&to=` | **New** (`finance:read`): collected and refunded tax by state and jurisdiction type, with the calculation source. CSV export optional. |
| GET | `/api/admin/finance` | Adds `taxByState[]`. |

## 5. Money flow (separate charges and transfers; backend only)

1. **Quote:** for each vendor order, the backend asks Stripe Tax and stores the result (`tax_quotes`). The client only displays it (rule 2).
2. **Order:** `POST /api/orders` re-uses the matching unexpired calculation, or recalculates and returns 409 `TAX_CHANGED` if the amount moved. It writes per-line and shipping tax. The order total and the single PaymentIntent amount include tax, exactly as today.
3. **Payment succeeded** (the existing Stripe webhook, `payment_intent.succeeded`): for each vendor order with `tax_source = 'stripe'`, a `tax_transaction_operations` row is queued. A worker then creates the tax transaction from the stored calculation, with the vendor order id as its reference **(verify** `create_from_calculation` and its time limit**)**. This records the sale for Stripe Tax reporting. A failure is retried and never blocks fulfilment.
4. **Transfers:** unchanged. The seller transfer is `payout_cents` (subtotal + shipping − fee), so **tax is never paid out to sellers**. It remains on the platform balance for remittance.
5. **Refunds:**
   - The refund amount is split proportionally into goods, shipping and tax (integer cents, largest remainder), and stored on `refunds`.
   - The Stripe refund for the buyer is unchanged (one refund of `amountCents`).
   - The tax part is queued as a tax-transaction reversal (`create_reversal`, partial or full **(verify)**).
   - The seller-side effect of refunds is unchanged by this plan.
6. **Remittance:**
   - The platform remits collected tax to each state where it's registered, from reports by state (Stripe Tax reports plus `/api/admin/tax/report`).
   - Moving funds for remittance is an owner and finance process outside the API. No tax money is ever moved to a seller.

Tax changes need tests and two reviewers (brief §9).

## 6. Security, tests and owner setup

### Security and redaction
- **Keys:** the Stripe secret key is server-only, as today. No new key exists: Stripe Tax uses the same platform account **(verify** that Stripe Tax is enabled on the account and needs no separate key**)**.
- **Test-mode lock (#59) stays:** `assertStripeTestConfig` (only `sk_test_`/`rk_test_` and the verified bundle) and `PAYMENT_SAFETY_ENABLED` gate all Stripe Tax calls too, behind a new server flag `STRIPE_TAX_ENABLED` (default `false`).
- **Addresses are never logged:**
  - Tax requests carry the buyer's full address and, for origin, the shop's private ship-from address (never public, rule 7).
  - Errors are logged as `{event, httpStatus, stripeCode, vendorOrderId}` only, in line with #74, #82 and the shared error mapping in #83.
  - Calculation payloads aren't stored. Only ids, amounts and the jurisdiction breakdown (state, type, rate and amounts, no address) are.
- **Tenant isolation:** sellers see tax only on their own vendor orders. Tax reports are staff-only (`finance:read`).
- **Idempotency:** every Stripe Tax write (transaction, reversal) has its own idempotency key from `tax_transaction_operations`.

### Test plan (Stripe TEST mode only)
- **Unit:**
  - the proportional refund split, with integer cents: the parts sum exactly and no part goes negative;
  - the context hash;
  - the fallback-policy matrix (A, B, C);
  - the zero rates for AK, DE, MT and NH (done in #91).
- **Contract, with a fake Stripe Tax client** (like the Stripe safety suites):
  - quote with per-line and shipping tax;
  - order with a reused calculation, then 409 `TAX_CHANGED`;
  - 503 `TAX_UNAVAILABLE` under A;
  - the fallback marking under B;
  - the tax transaction queued and created after payment, with lost-response reconciliation;
  - refunds split with a reversal;
  - redaction (no address in any log line);
  - tenant isolation.
- **Database (DB team, disposable PG17):**
  - 0015 constraints (line sums, refund tax cap);
  - functions and privileges;
  - rollback.
- **Opt-in TEST-mode run (manual, never in CI):** with the existing verified Stripe test bundle:
  - calculate tax for synthetic addresses in a registered and an unregistered state, with taxable and non-taxable shipping;
  - create and reverse a tax transaction **(verify** test-mode behaviour**)**;
  - record the evidence without addresses.

### What the owner must set up
1. **Tax advice (before any real transaction, brief §14):**
   - in which states VoxBazaar must collect as a marketplace facilitator (economic-nexus thresholds, for example Virginia; the brief cites more than $100k or 200 transactions per year);
   - the filing approach.
2. **Registrations:** register with each state's tax authority where required, then add each registration in Stripe Tax. Stripe Tax calculates only where registrations exist **(verify)**.
3. **Stripe Tax settings** (TEST first):
   - activate Stripe Tax;
   - the head-office or origin address;
   - the default product tax code;
   - the default tax behaviour (US prices are tax-exclusive);
   - the shipping tax code **(verify** field names**)**.
4. **Product tax codes:** approve a default code per category (handmade goods, clothing, personalised items, vintage) and any exceptions. Food is excluded at launch (brief §1).
5. **Decisions:**
   - the fallback policy (§2.1);
   - whether sellers may set a product tax code or only staff;
   - the tax-report access list.

## 7. Dependencies and ordered PRs

**Dependencies:**
1. `main` is frozen until #84 and #83 merge.
2. Real Stripe calls need the existing payment-safety activation. Until then, everything is built against fakes and Stripe TEST mode only.
3. Migration numbering must be coordinated with the Shippo proposal (#89, 0014). This plan uses 0015.
4. Shippo (#89) adds live-rate shipping. Its shipping amount feeds the same per-vendor-order calculation, so neither plan blocks the other.
5. The owner's tax advice and registrations (§6) are needed before any production enablement. The fallback decision (§2.1) is needed before PR 4.

**Ordered small PRs** (each with tests; tax PRs with two reviewers):

| # | PR | Contents | Needs |
| --- | --- | --- | --- |
| 0 | `fix(api): no fallback sales tax for AK, DE, MT and NH` | **Done in #91:** those states at 0 in `fallbackTaxRates`, with tests. The 6% default for other unlisted states remains until PR 4. | Merged |
| 1 | `docs/db: 0015 tax proposal` | Draft SQL, rollback and privilege review by the DB team (not applied) | This plan |
| 2 | `feat(api): Stripe Tax client (server-only, test lock)` | Calculation, transaction and reversal calls behind `STRIPE_TAX_ENABLED` and the #59 lock; redacted errors; idempotency; fake client. No routes. | — |
| 3 | `feat: tax codes for categories and products` | Admin category tax codes, optional product tax code from an allow-list, settings UI | 0015 applied, owner codes |
| 4 | `feat(api): tax per vendor order at quote and order` | Stripe calculation per vendor order, per-line and shipping tax, `tax_quotes` reuse, 409/503, fallback policy, checkout display | PRs 2–3, owner fallback decision |
| 5 | `feat(api): tax transactions after payment` | Outbox rows from the payment webhook, a worker, reconciliation of lost responses | PR 4 |
| 6 | `feat(api): refund tax split and reversals` | Proportional split on refunds, reversal outbox, refund DTO additions. **Payments area.** | PR 5 |
| 7 | `feat: tax report by state` | `/api/admin/tax/report`, `taxByState` in finance, Marketplace Admin page, CSV | PR 5 |
| 8 | `docs/ops: Stripe Tax runbook and TEST enablement` | TEST-mode run evidence, registration checklist, flag rollback, monitoring | PRs 2–7 |
