# Payment idempotency migration proposal

Status: Approved for implementation. Additive migration and backend logic are prepared in the isolated worktree. No migration has been executed; no schema, backfill, or database operation has been performed. See PAYMENT_SAFETY_IMPLEMENTATION.md for the implemented behavior and limitations.

## Reference proposal compatibility

Reviewed the main-workspace reference in place, without executing, editing or copying it:

`C:\PROJECT VBAZAAR\voxbazaar\docs\database\proposals\voxbazaar-database-r1.sql`

The requested double-extension `.sql.sql` path does not exist; the folder contains the single-extension file above. SHA-256: `B22DCE673BABA67F79A143C909FD3498B8A0AAA242E8094711C063C7610E8F80`. It is byte-identical to the teammate SQL examined in the initial audit.

- The reference contains 24 domain tables plus a Prisma migration ledger. Its identity, media, moderation, partial-index and search concepts are candidates for a future unified design, not a replacement for the existing 15-table backend schema.
- It has no orders, vendor orders, order items, inventory, payments, refunds, Connect accounts, transfers or tax records. Its notifications and audit tables do not provide webhook-event uniqueness or durable transfer receipts.
- The two tables proposed below have no name collision with the reference. `seller_transfer_operations.vendor_order_id` intentionally remains a text FK to the existing `vendor_orders.id`; the reference has no such table to reference. These additions do not require adopting the reference's UUID IDs, booths terminology, or role model.
- Preserve existing public IDs, global product-slug resolution, API field/status mappings, and the server-authenticated ownership checks introduced in P0. Stripe event/account/intent/charge/transfer identifiers remain text regardless of any future internal-ID decision.
- The reference overlaps existing `users`, `products` and `categories` names with incompatible definitions; `shops` versus `booths`, `refresh_tokens` versus `sessions`, `reports` versus `content_reports`, and `audit_log` versus `audit_logs` also require explicit mapping. Its booth-scoped product slugs cannot replace the current global product lookup.
- Never include its schema drop, PUBLIC schema-creation grant, or manually inserted Prisma history in these migrations. Any future adoption of its other structures requires separate additive migration approval and verification against the deployed database and matching migration source.

## Why approval is required

The implemented status-transition guard prevents repeated seller PATCH requests from initiating repeated transfers. It cannot record whether Stripe accepted a transfer before a timeout/crash, schedule a missed transfer after onboarding, or recover work after process restart. The current webhook handler has no durable event-ID receipt and still has unsafe failed-payment/success ordering.

The smallest proposed persistence change for these two concerns adds two tables without replacing any existing table, changing an existing identifier, or modifying historical orders. Notification outbox delivery, refund allocation/recovery, inventory expiry, and the complete financial ledger remain separate work.

## Proposed additive SQL (not executable application configuration)

Do not copy this into the startup schema runner or run it against any database without separate approval. The target schema, existing privileges, and migration mechanism must be verified before execution.

```sql
CREATE TABLE public.stripe_webhook_events (
  event_id          text PRIMARY KEY,
  event_type        text NOT NULL,
  object_id         text NOT NULL,
  stripe_account_id text,
  livemode          boolean NOT NULL,
  payload_sha256    char(64) NOT NULL
                    CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  outcome           text NOT NULL CHECK (outcome IN ('processed', 'ignored')),
  processed_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX stripe_webhook_events_object_idx
  ON public.stripe_webhook_events (object_id, event_type);

CREATE TABLE public.seller_transfer_operations (
  vendor_order_id    text PRIMARY KEY
                     REFERENCES public.vendor_orders(id) ON DELETE RESTRICT,
  idempotency_key    text NOT NULL UNIQUE,
  amount_cents       integer NOT NULL CHECK (amount_cents > 0),
  currency           text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  destination_account_id text NOT NULL,
  source_charge_id   text NOT NULL,
  stripe_transfer_id text UNIQUE,
  state             text NOT NULL DEFAULT 'pending'
                    CHECK (state IN (
                      'pending', 'in_flight', 'succeeded',
                      'failed', 'needs_reconciliation'
                    )),
  attempt_count     integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  lease_expires_at  timestamptz,
  last_error_code   varchar(64),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  completed_at      timestamptz,
  CHECK ((state = 'succeeded') = (completed_at IS NOT NULL)),
  CHECK (state <> 'succeeded' OR stripe_transfer_id IS NOT NULL),
  CHECK (state <> 'in_flight' OR lease_expires_at IS NOT NULL)
);

CREATE INDEX seller_transfer_operations_work_idx
  ON public.seller_transfer_operations (state, lease_expires_at);

REVOKE ALL ON TABLE public.stripe_webhook_events FROM PUBLIC;
REVOKE ALL ON TABLE public.seller_transfer_operations FROM PUBLIC;
```

A deployment-specific grant must give the verified backend runtime role only the required SELECT/INSERT/UPDATE permissions. Do not grant DELETE, TRUNCATE, schema creation, or table ownership to the runtime. No application role name is assumed in this proposal.

The one-operation-per-vendor-order constraint describes the current single full seller-transfer model. Installments, replacement transfers after reversals, and financial corrections require a separately reviewed model; do not overload this operation key.

## Proposed implementation after approval

### Webhook processing

1. Verify the signature against the raw body before accessing the receipts table.
2. Validate the event's expected environment/account, referenced PaymentIntent, amount and currency against server-owned order data. Unknown or not-yet-linked payments must not be permanently acknowledged as processed.
3. In one transaction, claim the event ID using its primary key, lock the parent order, apply only valid payment/inventory/vendor-order transitions, write the audit entry, and commit the receipt. Failed work rolls back both business changes and the receipt so provider delivery can retry.
4. A duplicate committed event receives the existing success response without repeating database effects. Distinct events for the same provider object still need business-state checks; do not impose uniqueness on (object_id, event_type), because valid repeated payment-attempt events can exist.
5. Do not treat an individual payment-attempt failure as terminal cancellation. Resolve failed-then-succeeded, canceled, late-success, and reservation-release behavior explicitly without relying on event timestamps or delivery order.

The receipt guarantees atomic database processing, not exactly-once email delivery. Existing fire-and-forget email must not be described as durable; a notification outbox would need a separate proposal if included later.

### Seller transfer processing

1. Create a pending operation atomically with the first eligible completion transition. Its immutable financial request snapshot and persisted unique idempotency key represent one logical transfer.
2. Claim work with a bounded lease and row lock. Call Stripe outside the database transaction using the persisted Idempotency-Key and frozen parameters.
3. Persist the provider transfer ID and succeeded state. Retrying the same logical request must not generate a new key or change its amount/destination/source charge.
4. Timeout/crash recovery must distinguish an unsubmitted request from an uncertain provider outcome. Reconcile with provider records instead of blindly posting again after Stripe's idempotency retention window. Lease expiry alone is not proof that no transfer happened.
5. Skip transfers with no remaining eligible earnings, and block any amount whose refund/dispute allocation is unresolved. Full refund/transfer reconciliation is still a release blocker outside these two tables alone.
6. Do not create operations for already-completed legacy orders until prior provider transfers have been reconciled. The existing audit text is not sufficient proof that a transfer was never sent.

## Deployment and rollback boundaries

- This proposal creates empty tables only; no historical backfill is authorized.
- Foreign-key creation takes locks on referenced objects; verify deployment timing and lock timeout on an approved disposable database first.
- Do not apply through API startup or Prisma reset/dev commands.
- Deploy consumers only after the approved tables/privileges exist, behind a controlled activation step.
- Roll back application use first; retain the tables and receipts for reconciliation. Dropping financial history needs separate approval.

## Required verification

Use mocked Stripe for request/response tests and fault injection. Real database concurrency tests require a verified isolated disposable database and explicit authorization; none have been run for this proposal.

Cover duplicate/concurrent events, process restart, failed-then-success events, amount/currency/intent mismatches, duplicate completion, crash before/after Stripe success, stale leases, replay outside provider key retention, disabled Connect accounts, and existing legacy payouts. These checks do not replace Capt's three-vendor financial-lifecycle acceptance gate.

## Primary references

- Stripe request idempotency: https://docs.stripe.com/api/idempotent_requests
- Stripe duplicate events and event ordering: https://docs.stripe.com/webhooks
