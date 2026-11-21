# VoxBazaar database audit and gap report

Date: 2026-11-12 · Author: Database Team (Maxwel) · Scope: schema `voxbazaar` as defined by migrations 0001–0007 on `main`.

This audit **reviews** the existing database. Nothing in this branch changes the schema, the migrations, or hosted Supabase. Every finding below is a recommendation for a future, separately reviewed migration.

Companion documents: [ERD](ERD.md) · [Data dictionary](DATA_DICTIONARY.md) · [Migration and rollback plan](MIGRATION_AND_ROLLBACK_PLAN.md) · [Validation evidence](VALIDATION_EVIDENCE.md).

## 1. Summary

| Area | Verdict |
| --- | --- |
| Schema structure (Order → VendorOrder → OrderItem, money in integer cents) | Sound. 20 tables, 108 constraints, 56 indexes, 6 triggers, 7 functions. |
| Migration readiness (0001–0007) | Ready. Rebuilt from `main` on a clean local cluster; history and SHA-256s match the manifest. |
| Supabase compatibility | **Identical schema.** All 10 fingerprint sections of a local build from `main` equal the Supabase Development fingerprint taken read-only on 2026-11-10. |
| Permissions (`vb_app`) | Good least-privilege baseline. 13 of 14 permission probes deny as intended. One real risk: `vb_app` may update `users.role` (AUD-01). |
| Transaction safety and inventory locking | Money and status rules are enforced by the database (18/18 probes) and stock never oversells (C01). **But concurrent checkouts can deadlock** (AUD-13, reproduced in C02): one buyer gets an HTTP 500 and the order is rolled back. |
| Stripe Connect readiness | Partial. Webhook receipts, transfer operations and refund idempotency exist. Missing: payment-attempt table, Connect account status constraints, transfer reversal on refund (section 6). |

Findings by severity: **High 1 · Medium 5 · Low 4 · Info 3** (AUD-01…AUD-13), plus 7 Stripe Connect gaps (SC-1…SC-7).

**Revision 2026-11-12 (owner review of PR #61):** AUD-13 added (checkout deadlocks); AUD-04 corrected (`orders_totals_valid` is not redundant, it alone requires `total_cents > 0`); AUD-03, AUD-07, AUD-08, AUD-10 and SC-7 corrected against the code; section 5 no longer claims that sorted locking prevents deadlocks; scripts now verify an enrolled disposable target; the 0007 reverse draft gained checksum, lock and object guards.

## 2. Method and evidence

1. Built a disposable PostgreSQL 16 cluster with a Supabase-like role layout (`supabase_admin`, `postgres`, `anon`, `authenticated`, `service_role`, `authenticator`), the repository's `vb_owner` / `vb_migrator` / `vb_app` roles, and applied 0001–0007 exactly as `apply-hosted.ts` does (`SET LOCAL ROLE vb_owner`, fixed `search_path`, one transaction per migration, history row with the manifest SHA-256).
2. Extracted the catalog with [`tools/catalog.sql`](tools/catalog.sql) (read-only) and generated the ERD and data dictionary with [`tools/gen_docs.py`](tools/gen_docs.py).
3. Compared the build with Supabase Development using [`tools/fingerprint.sql`](tools/fingerprint.sql) (section 4).
4. Ran 32 SQL probes and two concurrency tests (C01 last-unit race, C02 full-checkout deadlock) as `vb_app` ([`validation/`](validation/), runner [`tools/run-validation.sh`](tools/run-validation.sh)). Results: [VALIDATION_EVIDENCE.md](VALIDATION_EVIDENCE.md).
5. Read the backend code paths that write to the database: `routes/orders.ts`, `lib/inventory.ts`, `lib/refunds.ts`, `lib/payment-store.ts`, `lib/stripe-webhooks.ts`, `routes/seller.ts`, `routes/admin.ts`, `db/seed.ts`.

No query was sent to Supabase for this audit.

## 3. Schema audit findings

### AUD-01 · High · `vb_app` can change a user's role

`vb_app` holds column UPDATE on `users.role`, `users.staff_role` and `users.shop_id`. Probe S14 confirms `UPDATE users SET role = 'admin'` succeeds as `vb_app`. Any API bug that passes request fields into a user update becomes privilege escalation, and the database will not stop it. Nothing records who made the change.

Recommendation: revoke `UPDATE (role, staff_role, shop_id)` from `vb_app`. Move these changes into one `SECURITY DEFINER` function (for example `voxbazaar.set_user_role(user_id, role, staff_role, actor)`) that checks the allowed values, writes `audit_log`, and is the only path granted to `vb_app`. Routes that write these columns today: `seller.ts:48` (becoming a seller sets `role` and `shop_id`) and `admin.ts:163-186` (staff management sets `role` and `staff_role`); the function must cover both.

### AUD-02 · Medium · Vendor-order status rules disagree; `partially_refunded` is a ghost state

- `vendor_order_status_valid` (0003) allows `partially_refunded`; `vendor_orders_status_known` (0005) does not. Because both must hold, the effective rule is the stricter one, and `partially_refunded` can never be stored.
- `lib/refunds.ts` writes `partially_refunded` only into the `vendor_orders.history` JSON, while the trusted history table `order_status_history` (written by trigger) never sees it. The two histories already differ.
- `vb_app` can update `vendor_orders.history` freely, so the JSON copy is not trustworthy.

Recommendation: decide one of two designs and record it. (a) Partial refunds are not a status: drop the 0003 check, stop writing `partially_refunded`, and derive "partially refunded" from `refunds`. (b) It is a status: add it to `vendor_orders_status_known` and the transition trigger. Either way, treat `order_status_history` as the source of truth and plan to retire `vendor_orders.history` (keep the column, stop granting UPDATE, then drop it once the API reads the table).

### AUD-03 · Medium · Status and code columns without CHECK constraints

| Column | Values the API writes today | Proposed rule |
| --- | --- | --- |
| `payout_accounts.status` | `not_connected`, `onboarding`, `active` (`seller.ts`, `stripe-webhooks.ts`, `seed.ts`) | `CHECK (status IN ('not_connected','onboarding','active'))` and `CHECK (status = 'not_connected' OR stripe_account_id IS NOT NULL)`, as in R2 §4 |
| `verifications.status` | default `not_started`; `submitted` (`seller.ts:300`); `verified` (`admin.ts:48`, on shop approval). There is no rejected state. | `CHECK (status IN ('not_started','submitted','verified'))` |
| `reports.status` | `open`, `resolved`, `dismissed` (validated in `admin.ts` before the update) | `CHECK (status IN ('open','resolved','dismissed'))` so the rule also holds for other writers |
| `shops.state` | US state code from the shop form | `CHECK (state ~ '^[A-Z]{2}$')` |

Before adding any of these, run `SELECT DISTINCT` on each column in every environment that has data (Development has none today).

### AUD-04 · Low · Duplicate and overlapping constraints

| Table | Older constraint | Overlaps with | Note |
| --- | --- | --- | --- |
| `refunds` | `refunds_positive` | `refunds_amount_positive` | identical |
| `orders` | `orders_totals_valid` (0003) | `orders_amounts_nonnegative` + `orders_total_matches` (0007) | **Not redundant**: only the 0003 constraint requires `total_cents > 0` (an order must cost something). Keep it, or add `CHECK (total_cents > 0)` under a new name in the same migration that drops it. |
| `orders` | `order_payment_object` | `orders_payment_shape` | subsumed (the 0007 check already requires a JSON object) |
| `vendor_orders` | `vendor_order_totals_valid` (0003) | `vendor_orders_payout_matches` + `vendor_orders_amounts_nonnegative` | equivalent: its extra `payout_cents >= 0` follows from `platform_fee_cents <= subtotal_cents` and `shipping_cents >= 0` in 0007 |

Harmless for data, but the older names win the error race (probe I06 reports `vendor_order_totals_valid`, not the newer name). Code that maps constraint names to API errors must know both. Recommendation: drop `refunds_positive`, `order_payment_object` and `vendor_order_totals_valid`; for `orders_totals_valid`, either keep it or replace it with an explicit `orders_total_positive` check first. Probe I07 covers the 0007 total rule; a probe for `total_cents = 0` must keep failing after any such change.

### AUD-05 · Low · Five foreign keys without a supporting index

`order_items_shop_id_fkey`, `products_category_fkey`, `refund_vendor_parent_fk`, `reviews_user_id_fkey`, `users_shop_fk`. These match the Supabase Performance Advisor (INFO). They matter when the parent row is deleted or updated (full scan of the child) and for joins such as "all order lines of a shop". Recommendation: add the five indexes; on a non-empty database use `CREATE INDEX CONCURRENTLY` outside a transaction, which needs a separate executor path.

### AUD-06 · Medium · Variant stock is invisible to the database

Products with variants keep per-option stock inside `products.variants` (JSONB). `products_stock_nonnegative` protects only the top-level `stock`. `adjustStock` locks the row and checks under the lock, so today's code is safe (section 5), but any other writer (admin edit, import, future service) can store a negative or missing variant stock and the database will accept it. Recommendation: short term, a CHECK function that rejects a negative `options[*].stock`; long term, a `product_variants` table with its own `stock >= 0` constraint.

### AUD-07 · Low · `vb_app` can hard-delete products

`vb_app` has DELETE on `products`. Since 0006 a product with order lines cannot be deleted (`order_items_product_id_fkey` RESTRICT, probe I16), and a review always belongs to an order line (`orders.ts:143` checks the product is in the vendor order), so the `reviews.product_id … ON DELETE CASCADE` cannot fire through normal flows. What remains: deleting an unsold listing leaves `threads.product_id` pointing at nothing (AUD-08) and loses the listing's history. Recommendation: soft delete (`status = 'removed'`, already a known status label) and revoke DELETE, and change the reviews FK to RESTRICT so the cascade cannot fire if data ever arrives another way.

### AUD-08 · Low · Relations the database does not know about

- `threads.product_id` has no foreign key (a thread can point to a deleted or non-existent product).
- `reports.target_id` is polymorphic (`target_type` is already checked: `product`, `shop`, `review`) and cannot have a FK; the API must validate the target exists. A trigger could check it if needed.

### AUD-09 · Info · Unchecked JSONB columns

`orders.contact`, `orders.address`, `products.images`, `products.variants`, `products.personalization`, `products.processing_days`, `vendor_orders.processing_days`, `shops.shipping`, `shops.policies`, `settings.value`, `verifications.data`. Only `orders.payment` and the vendor-order item list are shape-checked. Minimum recommendation: `jsonb_typeof(...) = 'object'` or `'array'` checks so a scalar can never be stored. `verifications.data` holds the seller's INFORM Act details, including the full business or home address; see AUD-12.

### AUD-10 · Info · `adjustStock` silently skips a missing product

`lib/inventory.ts` does `if (!p) continue`. Since 0006 this branch is unreachable for real orders: every line of a vendor order is an `order_items` row whose product cannot be deleted (RESTRICT), and at checkout the order-line trigger rejects a line whose product is gone (`VBX_INVALID_ITEMS`, probe I05). Recommendation: turn the silent `continue` into an error so a future change that breaks this assumption is noticed.

### AUD-11 · Info · Random order ids

Order ids are generated in the API (`VB-` + 6 time characters + 2 random characters). A collision is unlikely but surfaces as a primary-key violation, which `index.ts` returns as HTTP 500 `INTERNAL`. Recommendation: retry once on `23505` for `orders_pkey`.

### AUD-12 · Medium · Sensitive data stored in plain JSON

`verifications.data` (INFORM Consumers Act details: legal name, phone, full business or home address, `homeBased`) and `orders.contact` / `orders.address` (buyer PII) are readable by `vb_app` in full. Brief rule 7 says a seller's home address is never public; the API honours this (`seller.ts` returns only city and state), but the database cannot. There is no column-level separation and no encryption beyond the provider's disk encryption. Recommendation: move the address fields of `verifications.data` into their own table or column that only staff routes read, consider `pgcrypto` encryption with a key held outside the database, and keep bank and tax identifiers in Stripe only (they are not stored today; keep it that way).

## 4. Supabase compatibility

| Section | Count | Local build from `main` (2026-11-12) | Supabase Development (2026-11-10, read-only) |
| --- | --- | --- | --- |
| acl | 272 | `d76fbc7ccd379f274d7606aa2fcc6374` | same |
| columns | 192 | `2bcade61054b1051888374de6d27df44` | same |
| constraints | 108 | `047aaf606ad6f943416f684fc0a05b86` | same |
| functions | 7 | `b71ebbdf33770b65e2d7371739426737` | same |
| history | 7 | `228bbba9030c9a1f49c4e3d4fb056b21` | same |
| indexes | 56 | `f38fd0ada853c7221cd4e085f5ffd6a6` | same |
| memberships | 4 | `38171eb747e77e11a779e753a79d4a58` | same |
| relations | 79 | `71b515ab919cdf246e300a804c8a5a4f` | same |
| roles | 3 | `4552b2ea435ef0754f4d1b6eedb6e668` | same |
| triggers | 6 | `02ac35bd0701c9da7f9e31de31a2891b` | same |

The fingerprint was taken again after the validation suite ran and is unchanged (the suite rolls back or writes only fixture rows).

Differences that remain, by design or by platform:

| Topic | Local | Supabase Development | Impact |
| --- | --- | --- | --- |
| PostgreSQL version | 16.15 | 17.11 | `MAINTAIN` privilege exists only on 17; excluded from the fingerprint, checked separately on Supabase (none granted to `vb_*`). Migrations use no 17-only syntax. |
| Connection | Unix socket, trust auth | Session pooler, TLS `verify-full`, password roles | Local scripts never carry passwords. |
| Platform roles | simulated `anon`, `authenticated`, `service_role`, `authenticator` | real, plus the provider's `supabase_*` roles | On Supabase these roles have no USAGE on `voxbazaar` (evidence 2026-11-10). |
| Data API (PostgREST) | none | OFF (screenshot accepted) | `voxbazaar` is not exposed. Keep it OFF or keep the schema out of the exposed list. |
| RLS | off | off | By design: the API is the only client and enforces tenant isolation; RLS would add nothing while the Data API is off. Revisit if the Data API is ever turned on. |
| Extensions | `plpgsql` | `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault` | Migrations do not depend on any extension. |
| Data | validation fixture only | empty | — |

## 5. Security and integrity

What the database already guarantees, each confirmed by a probe in [VALIDATION_EVIDENCE.md](VALIDATION_EVIDENCE.md):

- `vb_app` cannot create objects (S01–S02), truncate (S03), change order money after insert (S04–S05), write derived tables (S06–S07), delete orders or change refunds (S08–S09), touch migration history or the audit log (S10–S11), call trigger internals (S12) or assume the owner role (S13).
- Order totals equal the sum of vendor orders, checked at commit (I01–I03); vendor subtotal equals its lines (I04); lines belong to the vendor's shop (I05); payout = subtotal + shipping − fee (I06); total = items + shipping + tax (I07).
- Payment JSON has a valid shape (I08); status matches the delivery method (I09); illegal transitions are rejected and legal ones are written to `order_status_history` with the actor from `vbx.actor` (I10–I11).
- Refunds cannot exceed what was paid (I12–I13) and must belong to the right order (I14); stock cannot go negative (I15); sold products cannot be deleted (I16); one PaymentIntent per order (I17); one vendor order per shop per order (I18).

**Inventory locking: no oversell.** `adjustStock` locks each product with `SELECT … FOR UPDATE` and computes the new value under the lock. Test C01 isolates that step: two buyers for the last unit, exactly one sells and the other gets `OUT_OF_STOCK`; the control without `FOR UPDATE` sells the unit twice (lost update). The lock is load-bearing: the API writes an absolute value (`stock = next`), so the `stock >= 0` constraint alone would not catch a lost update.

**Checkout concurrency: deadlocks (AUD-13).** C01 does not exercise the whole checkout. C02 replays the exact statement order of `POST /api/orders` in two sessions, and it deadlocks. See AUD-13 below. C02 still does not cover: the Bun driver itself, cancellation or refund restoring stock concurrently with a checkout, variant stock in JSONB, or more than two concurrent buyers.

### AUD-13 · Medium · Concurrent checkouts can deadlock

Reproduced with C02 on the local replica (PostgreSQL 16, default `deadlock_timeout` 1 s); the second buyer's checkout is aborted with SQLSTATE 40P01, which the API returns as HTTP 500 `INTERNAL`. No stock or money is corrupted (the whole transaction rolls back), but a buyer loses a checkout under load. Two independent causes:

1. **Same product, FK lock vs row lock.** For each shop the API inserts the vendor order first; the 0006 trigger then inserts `order_items`, whose foreign key takes `FOR KEY SHARE` on each product. Only afterwards does `adjustStock` take `FOR UPDATE` on the same product. `FOR UPDATE` conflicts with another transaction's `FOR KEY SHARE`, so two checkouts of one product wait on each other.
2. **Several shops, no global lock order.** `adjustStock` sorts product ids only inside one shop group; groups are processed in the order the items arrive in the request. Buyer A (shop X then shop Y) and buyer B (shop Y then shop X) lock in opposite orders.

| Variant tested in C02 | same product | two shops, opposite order |
| --- | --- | --- |
| today (`FOR UPDATE` per shop group) | deadlock | deadlock |
| `FOR NO KEY UPDATE` per shop group | both commit | deadlock |
| lock all products of the order first, sorted, `FOR NO KEY UPDATE` | both commit | both commit |

Recommendation (backend change, needs its own PR and tests): before inserting the order, lock every product of the request once, sorted by id, with `FOR NO KEY UPDATE`; keep `adjustStock`'s re-check under the lock (use `FOR NO KEY UPDATE` there too). Cancellation and refunds (`restoreStock`) should use the same order. Optionally retry the whole checkout once on 40P01.

## 6. Stripe Connect readiness

Already in the schema (0002–0007): `stripe_webhook_events` (event-id receipts, payload hash), `seller_transfer_operations` (one transfer per vendor order, unique idempotency key and transfer id, lease, state machine with consistency checks), `payout_accounts.stripe_account_id` unique, `orders_stripe_intent_unique`, `refunds_provider_ref_unique`, and the refund cap trigger.

Gaps against R2 §4 (`docs/database/proposals/r2/0001_init.sql.draft.txt`) and `PLAN.md` §4:

| # | Gap | Why it matters | Requirement for the future migration |
| --- | --- | --- | --- |
| SC-1 | No payment-attempt table; payment state lives in `orders.payment` JSON | One attempt per order only; a retry overwrites history; no place for the charge id used as `source_transaction` | Add `payments` (R2 shape): `provider_payment_id` and `provider_charge_id` unique, `idempotency_key` unique, status CHECK, `succeeded_at` consistency. Backfill one row per paid order from the JSON, keep the JSON readable until the API switches. |
| SC-2 | `payout_accounts.status` unchecked; no `charges_enabled` / `payouts_enabled` / `requirements_due` | A typo or unexpected value from a webhook can mark a shop payable | AUD-03 checks, plus capability booleans updated only from `account.updated` webhooks. |
| SC-3 | A refund is blocked whenever a transfer operation exists (`refunds.ts` → `REFUND_REQUIRES_RECONCILIATION`) | After a seller is paid, a buyer can never be refunded through the system | Add transfer reversals: `transfer_reversals` (or `reversed_cents` on the operation) with its own idempotency key, linked to the refund. |
| SC-4 | Pending refunds live in `orders.payment.pendingRefund` (one per order) | Two vendor orders in the same order cannot be refunded in parallel; state is not queryable | Give `refunds` a `state` (`pending`, `succeeded`, `failed`, `needs_reconciliation`) and an `idempotency_key` unique column, insert the row before calling Stripe. |
| SC-5 | Webhook receipts store only a hash and the outcome | Failed events cannot be replayed from the database | Optional: R2 `payment_events` with payload and attempt counters; keep `stripe_webhook_events` as the dedupe key. |
| SC-6 | PaymentIntent is created after the order commits (idempotency key `vb-order-<id>-payment-v1`) | A crash between the two leaves an unpaid order holding reserved stock and no `intentId`; nothing retries it or releases the stock | Covered by SC-1: create the `payments` row in the order transaction, then call Stripe with its key; add a job that retries or expires attempts without an intent. |
| SC-7 | Only `seller_transfer_operations` stores a currency (`CHECK (currency = 'USD')`, uppercase); orders and refunds have none, and USD is implied. The API lowercases it for Stripe (`transfers.ts`) and webhooks require `usd` | Two spellings must be kept in sync by code; a future multi-currency change has nothing to build on | In the `payments` table, use one convention (Stripe's lowercase `usd`) with a CHECK, and document that order amounts are USD cents. |

Rules for that migration: additive only, no change to existing ids or API fields, `vb_app` grants listed column by column, tested with this validation suite plus new probes, and applied through the reviewed-digest process in the [migration plan](MIGRATION_AND_ROLLBACK_PLAN.md).

## 7. Recommended next migrations (proposals only)

| Order | Migration | Findings | Risk |
| --- | --- | --- | --- |
| 0008 | Revoke role columns from `vb_app`, add `set_user_role()`; revoke `vendor_orders.history` UPDATE | AUD-01, AUD-02 | Needs API change first |
| 0009 | Status CHECKs, JSONB type checks, drop the redundant constraints (keeping a `total_cents > 0` rule) | AUD-03, AUD-04, AUD-09 | Low on empty DB |
| 0010 | Five FK indexes | AUD-05 | Low |
| 0011 | Stripe Connect: `payments`, refund state, reversals, Connect capability columns | SC-1…SC-7 | Needs design review |
| (code) | Checkout lock order: pre-lock products sorted with `FOR NO KEY UPDATE` | AUD-13 | Backend PR with C02 as its regression test |

None of these is included in this branch.
