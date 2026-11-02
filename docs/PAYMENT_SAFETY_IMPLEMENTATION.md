# VoxBazaar payment safety implementation and review

Status: implementation prepared in `fix/backend-security-p0`; migration NOT EXECUTED. No PostgreSQL connection, schema operation, live Stripe call, Git commit, push, merge or deployment has been performed. The teammate R1 reference is unchanged and is not imported into migrations.

## Exact additive SQL

The authoritative file is `apps/api/db/migrations/20261102_payment_safety.sql`. It creates only the approved `stripe_webhook_events` and `seller_transfer_operations` tables, their two indexes and approved constraints, then revokes PUBLIC table privileges. A transaction and 5-second lock timeout wrap the reviewed SQL. It contains no schema drop, backfill, identifier conversion or Prisma history.

`apps/api/db/schema.sql`, `db/migrate.ts` and startup loading are unchanged. The migration is deliberately NOT discovered or run by the API. No down migration drops financial history automatically.

## Activation and review boundary

`PAYMENT_SAFETY_ENABLED` defaults to false. Stripe checkout, webhook processing, real-payment fulfillment and recovery fail closed until explicitly activated after the migration and runtime permissions have been verified in a separately approved environment. No-charge orders remain an explicit local development/test facility; they cannot authorize production fulfillment.

Before any execution, separately approve and verify an isolated disposable database, its connection target, PostgreSQL version, migration timing and application role. Runtime grants must use the actual verified role, with SELECT/INSERT and only necessary UPDATE permissions on these tables. Prefer column-scoped UPDATE permissions so frozen financial request/receipt identity fields cannot be edited by the runtime. Do not grant ownership, DELETE, TRUNCATE or schema creation to the runtime. This implementation neither guesses nor changes deployment roles.

## Transaction and provider boundaries

| Operation | Boundary |
| --- | --- |
| Webhook | Verify raw-body HMAC, timestamp, mode/account and envelope first. In one transaction, insert the unique receipt, lock the parent, lock vendor orders in ID order, perform business changes and audit, then commit. Errors roll back the receipt and business changes together. |
| Duplicate event | A conflicting insert waits on the database unique key; committed duplicate content returns the existing success DTO. Canonical payload hashing tolerates JSON whitespace/key ordering but rejects changed content for the same event ID. |
| Payment success | Require the linked platform intent, exact integer amount/USD, succeeded status, received amount and source charge. Repeated success does not repeat effects. Late success after released stock/legacy failure is recorded for reconciliation without enabling fulfillment. |
| Failure/cancellation | Individual attempt failure does not release stock or cancel the intent. Terminal cancellation releases eligible reserved items once; stockReleasedAt plus parent/vendor locking prevents a second release. Unsafe legacy fulfillment is held for reconciliation. |
| Account update | Lock the connected-account row, then perform a bounded current-state GET. Use current provider capability state rather than the stale event snapshot. This bounded network read is deliberately inside the account transaction to prevent reordered activation snapshots. |
| Seller completion | Lock parent then vendor, validate confirmed payment, and insert the frozen pending transfer operation atomically with the status transition and audit. Missing Connect identity/charge or unresolved refunds block operation creation. |
| Transfer claim | Lock parent, vendor and operation. Only never-attempted eligible pending work may send. Increment attempt_count and commit a bounded lease before any provider POST. Freeze key, amount, currency, destination, charge and metadata. |
| Transfer HTTP | Runs outside the financial transaction. POST uses the persisted Idempotency-Key and an 8-second default timeout; no helper-level automatic retry. |
| Transfer receipt | Lock parent/vendor/operation again and compare attempt_count plus in_flight state. Persist the provider transfer ID, success and audit atomically. A stale worker cannot overwrite a newer attempt or receipt. |
| Recovery | Expired/uncertain work uses GET reconciliation with frozen account/group/metadata and exact response matching. Scan at most four pages. Missing, duplicate, reversed, mismatched or incomplete results remain on hold. No automatic second POST, including beyond provider key retention. |
| Refund guard | Existing refund calls take the same parent/vendor locks, check transfer operations and recheck remaining amount. An existing transfer operation blocks an uncoordinated refund. Pending/uncertain provider results commit a blocking payment flag rather than a false completed refund. The legacy refund network call remains inside this transaction, bounded by the provider timeout. |

All stock adjustment callers use a deterministic product-ID lock order. SQL fragments and parameter bindings remain repository-owned; amounts, operation keys and Stripe options cannot be supplied by the frontend.

## Recovery command (prepared, NOT RUN)

`bun src/jobs/recover-transfers.ts --run --limit=25` is an explicit operator action, not an API startup task or automatic timer. It requires separately approved isolated DB access and Stripe test credentials for integration testing. It can POST never-attempted pending transfers, so it is NOT a read-only command. Without `--run`, it prints usage and does not import the payment/DB module.

Each batch claims work safely and reports the result. Onboarding-pending operations remain pending and yield queue position. Repeated seller completion requests may safely resume an existing operation, but never create one for an already-completed legacy order. Definitively rejected operations are failed and require review. Unconfirmed operations remain needs_reconciliation; operator reconciliation is required if no matching transfer can be proved. There is no reset-key or force-pay endpoint.

## Preserved contracts

Existing API paths, methods, text IDs, parent/vendor relationships, authentication/ownership protections and successful response DTOs are preserved. The webhook keeps its existing 201 `{ data: { received: true } }` response. Seller completion may return a provider/reconciliation error after the fulfillment transaction has committed; subsequent attempts inspect the same operation. Transfer keys/receipts are not exposed in public DTOs.

New safety errors use the existing error envelope: PAYMENT_SAFETY_DISABLED (503), PAYMENT_NOT_LINKED (503), PAYMENT_EVENT_MISMATCH (409), PAYMENT_RECONCILIATION_REQUIRED (409), TRANSFER_REQUIRES_RECONCILIATION (409/502), and REFUND_REQUIRES_RECONCILIATION (409/502).

## Verification performed without PostgreSQL

Focused commands from `apps/api`:

```text
bun test ./test/security-p0.test.ts ./test/payment-safety.test.ts ./test/durable-payments.test.ts
```

The first two suites preserve the previous authorization/configuration/fulfillment checks. The durable suite tests the real payment services, signature verifier and REST transport against a serializable in-memory transaction/constraint model and synthetic fetch responses. Its mocks run in a child process and block unmodelled SQL; no test connects to PostgreSQL or calls Stripe. Transaction rollback, restart behavior, concurrent receipts/claims, stale leases, timeout/crash injection, malformed responses, three-vendor allocation, refund races and API response shape are covered.

The model is not proof of PostgreSQL isolation, locks, Bun SQL encoding, real constraints or permissions. No live/test-mode Stripe account was contacted. No offline PostgreSQL SQL parser was available; the DDL has source review only until isolated execution is separately approved.

Full API type checking still reports the five verified foundation diagnostics in auth.ts and seller.ts (array/null inference). The patch introduces no new diagnostics. Do not describe the full API type check or CI as green. Shared-package type checking and diff checks are separate checks.

Do not run the unfiltered test suite: the pre-existing `test/api.test.ts` executes a database reset. It was not run. Its explicit no-charge fixture opt-in remains, with no new tables needed for that local flow.

## Remaining release blockers and limits

- Actual unique-key waiting, READ COMMITTED row rechecks, deadlocks, transaction rollback/commit-loss behavior, FK locks, role grants and Bun JSON/timestamp bindings require PostgreSQL integration testing.
- Unknown transfer outcomes intentionally sacrifice automatic payout availability for safety. No confirmed-match result means no further POST. Manual review is required; absence from a bounded list is not proof that money was never sent.
- Previously completed orders are not backfilled. Audit prose is not proof that a historical transfer never happened; reconcile provider history before considering any legacy payout.
- A notification outbox is not included. Payment commits precede best-effort notifications; a crash can lose a notification. Exactly-once email is not claimed.
- Checkout reservations still have no expiry. A failed PaymentIntent creation/abandoned checkout can retain stock; this patch does not add a reservation model or payment-attempt recovery API.
- Refunds/disputes/tax are not a complete financial ledger. External dashboard refunds/disputes are not fully reconciled. After a successful external refund, a crash or database failure before its legacy refund transaction commits can still lose the local record/marker. A separate durable refund journal/reversal design is needed before production money flows. The narrow refund guard does not solve this crash window.
- The approved operation PK represents one full seller transfer per vendor order. Installments, replacement transfers after reversals, re-payouts and corrections need a separately approved model.
- Stripe API/account-version compatibility and current provider behavior remain unverified against an account. Test-mode replay and Capt's full three-vendor payment/refund/payout gate are still required.
- No automatic polling worker is installed or started. Operators must approve scheduling/recovery in the intended environment.

## Isolated database integration checklist (requires separate approval)

1. Verify a disposable database and restricted role; execute only the prepared additive migration under supervision. Confirm only the two approved tables/indexes/constraints were added and no R1 SQL was loaded.
2. Verify duplicate event inserts in separate connections: waiting, rollback/retry, conflicting content and one committed business effect.
3. Race completion, cancellation, refunds, account updates and recovery across separate API processes. Verify parent/vendor/operation/product lock order and bounded deadlock behavior.
4. Exercise real Bun SQL JSON/timestamp encoding and compare-and-set updates, including connection loss at commit and lease expiry with a stale worker.
5. Use mocked provider endpoints first, then separately approved Stripe test mode for transfer pagination, source_transaction, metadata, idempotency, signature rotation and provider errors. Never use live credentials for this verification.
6. Verify activation-off behavior, runtime grants, legacy-operation absence and readiness/reporting before any scheduling.
7. Keep the full financial lifecycle blocked until reservation expiry, refunds/reversals, disputes, tax, reconciliation and three-vendor acceptance are independently verified.

## Modified-file manifest

26 pending files relative to the pinned foundation. Earlier security changes are retained.

| File | Scope |
| --- | --- |
| `apps/api/.env.example` | Prepared/updated in this phase |
| `apps/api/README.md` | Prepared/updated in this phase |
| `apps/api/db/migrations/20261102_payment_safety.sql` | Prepared/updated in this phase |
| `apps/api/src/jobs/recover-transfers.ts` | Prepared/updated in this phase |
| `apps/api/src/lib/env.ts` | Prepared/updated in this phase |
| `apps/api/src/lib/inventory.ts` | Prepared/updated in this phase |
| `apps/api/src/lib/payment-policy.ts` | Prepared/updated in this phase |
| `apps/api/src/lib/payment-store.ts` | Prepared/updated in this phase |
| `apps/api/src/lib/services.ts` | Prepared/updated in this phase |
| `apps/api/src/lib/stripe-webhooks.ts` | Prepared/updated in this phase |
| `apps/api/src/lib/transfers.ts` | Prepared/updated in this phase |
| `apps/api/src/routes/admin.ts` | Inherited from earlier P0 work |
| `apps/api/src/routes/misc.ts` | Prepared/updated in this phase |
| `apps/api/src/routes/orders.ts` | Prepared/updated in this phase |
| `apps/api/src/routes/seller.ts` | Prepared/updated in this phase |
| `apps/api/test/api.test.ts` | Inherited from earlier P0 work |
| `apps/api/test/durable-payments.cases.ts` | Prepared/updated in this phase |
| `apps/api/test/durable-payments.test.ts` | Prepared/updated in this phase |
| `apps/api/test/helpers/payment-memory-store.ts` | Prepared/updated in this phase |
| `apps/api/test/payment-safety.cases.ts` | Prepared/updated in this phase |
| `apps/api/test/payment-safety.test.ts` | Inherited from earlier P0 work |
| `apps/api/test/security-p0.cases.ts` | Inherited from earlier P0 work |
| `apps/api/test/security-p0.test.ts` | Inherited from earlier P0 work |
| `docs/API_CONTRACT.md` | Prepared/updated in this phase |
| `docs/PAYMENT_IDEMPOTENCY_MIGRATION_PROPOSAL.md` | Prepared/updated in this phase |
| `docs/PAYMENT_SAFETY_IMPLEMENTATION.md` | Prepared/updated in this phase |

Exact migration SHA-256: `3366b50166a4d3f477d7f42aa6a4374cfb0df78e18f1417af6a5fe622e5d41be`.
