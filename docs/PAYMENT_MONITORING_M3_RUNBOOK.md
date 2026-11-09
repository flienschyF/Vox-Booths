# M3 payment monitoring and reconciliation escalation

This is an explicit **database-only** worker, disabled by default. It does not call Stripe, create/recover/cancel PaymentIntents, issue refunds/transfers, release stock, settle payments, clear review flags, or run migrations. It observes unresolved local Stripe checkouts and escalates validated stale rows for human review. Age cannot establish whether a buyer paid, abandoned checkout, or experienced a missing webhook.

## Activation gates

Keep `PAYMENT_MONITOR_ENABLED=false` until independent review and separate operator authorization. Supabase Development migrations 0001–0007 and hosted verification remain separately blocked. PR #54 must be accepted and this M3 change reviewed before a coordinated backend release. This runbook grants no hosted or Stripe authorization.

The worker needs its own approved runtime `DATABASE_URL`, private schema, TLS/CA and Session Pooler configuration. Use **vb_app**, never `postgres`, `vb_owner` or `vb_migrator`; the job rejects `MIGRATION_DATABASE_URL`. It does not need JWT, email or Stripe secrets. Use the existing database client safeguards, a small dedicated connection budget and private credential custody. No `.env` is needed by this command: explicitly provide the separately approved worker environment.

| Setting | Default | Validation |
| --- | --- | --- |
| PAYMENT_MONITOR_ENABLED | false | Explicit true/false; no automatic startup/scheduling |
| PAYMENT_MONITOR_WARN_MINUTES | 60 | Whole minutes 1–43200, less than reconciliation threshold |
| PAYMENT_MONITOR_RECONCILE_MINUTES | 180 | Whole minutes greater than warning, maximum 43200 |
| PAYMENT_MONITOR_RECHECK_MINUTES | 15 | Whole minutes 1–1440; checks clamp to the next age boundary |

Warning uses immutable creation time. Escalation requires ALL deadlines: creation plus reconciliation age, the stored reservationExpiresAt plus 30 minutes of expiry retry allowance, and any stored expiryNextAttemptAtMs plus the two-minute lease. Missing/invalid expiry or retry data is INVALID_LOCAL_STATE, never permission to hold. A future reservation must remain unheld even for an old order. Worker startup rejects reconciliation thresholds earlier than configured CHECKOUT_RESERVATION_MINUTES plus 30, and pure policies below 30 minutes; per-row stored expiration still takes precedence when settings changed after checkout. These checks do not extend the existing 23-hour unlinked PaymentIntent recovery cutoff.

Production claim/inspection/queue times come from PostgreSQL clock_timestamp(), with a fresh time read after row locking. Only batch duration and summary timestamps use host time. Isolated tests may explicitly inject a clock. Upstream checkout/expiry writers still use their own clocks, so verify synchronization before activation; persisted reservation and retry deadlines are authoritative for this worker. Monitor clock reads use the same private schema/connection and do not construct the application env or provider modules.

### Slow payment methods — activation restriction (F2)

M3 activation is restricted to a separately verified card-only checkout configuration. Current paymentIntentParams uses automatic_payment_methods and does NOT itself enforce that restriction. Therefore activation remains BLOCKED until payment operations and a separately reviewed checkout change/provider configuration establish the actual enabled-method allowlist and verify existing intents. Do not assume a dashboard default or test-mode settings prove the restriction. Changing request parameters under an existing PaymentIntent idempotency key can break recovery; preserve original attempts and review new-attempt versioning before such a change. No checkout request parameters are changed in this patch.

ACH/debit, bank redirects and other deferred payment methods are not authorized for M3 rollout. Supporting them needs persisted method/provider-state evidence, method-specific settlement windows and verified delayed-webhook tests before lifting this restriction. A processing outcome is NEVER failed or canceled by M3: existing expiry returns payment_in_progress, preserves stock and schedules a retry; M3 honors that retry plus its lease. If provider access is unavailable and the safe deadlines eventually pass, M3 can only flag unresolved review while preserving status and stock. A later valid success before a hold settles normally; after a hold it remains a manual reconciliation case.

Only after separate activation approval, the explicit command is:

```text
bun --no-env-file src/jobs/monitor-payments.ts --run --limit=25 --budget-ms=20000
```

The command without `--run` is inert. It is not started by the API, expiry job, migration runner or package startup. Maximum batch is 100; the bounded work budget is 100–60000ms. Claims, inspections and queue transactions use transaction-local 1-second lock and 5-second statement timeouts. Startup privilege and clock reads also require the supervisor deadline and configured connection timeout. The batch budget prevents starting more row evaluations; it is not cancellation of an already executing transaction. Allow additional time for a current query, the final aggregate query and connection close; use a supervisor hard deadline above those bounds and a shutdown grace period. A forced kill can leave an uncertain commit, which the next run handles through durable claims and state validation.

## State and concurrency policy

The selector claims only Stripe `requires_payment` rows without stock release or either reconciliation flag. Claims commit a random token, last-check time and 120-second lease under `FOR UPDATE SKIP LOCKED`. Due rows rotate by last evaluation time, creation and ID. Held rows do not monopolize batches. Implausibly distant or malformed retry metadata is eligible for repair rather than suppressing checks indefinitely.

For each claim, the worker locks parent order then vendor orders, matching the financial lock order. It verifies claim ownership, the still-unresolved payment state, creation time, positive bounded total, nonnegative component totals, aggregate vendor totals, nonterminal vendor states and a well-formed linked PaymentIntent identifier when present. This validates local consistency only; it does **not** verify provider outcome.

| Condition | Action |
| --- | --- |
| Below warning threshold | Persist next check; financial state unchanged |
| Warning age reached | Persist first warning once and append audit marker; stock/status unchanged |
| Reconciliation age reached with valid local state | Set existing `reconciliationRequired=true`, record escalation metadata and audit marker; payment status remains `requires_payment`, stock remains held |
| Invalid local data | Record `INVALID_LOCAL_STATE`, defer evaluation and alert; no speculative financial state change |
| Paid/released/reviewed order, changed token, expired claim | Skip; never overwrite concurrent financial work |
| Transaction timeout/failure | Roll back that evaluation; committed claim lease backs off retry; report an error |

All M3 metadata is inside server-only `payment.paymentMonitor`, excluded from order DTOs. The existing public response contract is preserved. Reconciliation takes priority in existing frontend state interpretation.

Before escalation, a valid signed success settles normally. After escalation, a delayed success records its charge through the existing webhook logic but leaves the review hold; it does not automatically fulfill or clear flags. A delayed signed cancellation on a reconciliation/refund-review hold is recorded without releasing stock or changing its status. Duplicate receipts remain idempotent, mismatched events fail closed, and out-of-order failure/cancellation cannot undo a paid order. Cancellation without a review hold retains the existing definitive-cancellation release behavior. Expiry and payment resume already refuse reconciled orders; M3 does not replace or schedule expiry.

## Structured monitoring and alerts

Every completed batch emits one allowlisted JSON record: event/version, random run ID, start/end timestamps, status, effective thresholds, budget flag, batch counters and queue gauges. There are no order/PaymentIntent/event/charge IDs, contact details, order access keys, client secrets, raw payloads, URLs or raw error messages in these summaries. Persisted internal audit rows contain the affected order ID and generated run ID for private correlation. Never forward audit bodies to public worker logs or alert labels.

Batch counters are `selected`, `checked`, `pending`, `warning`, `reconciliation`, `invalid`, `skipped`, `errors`. `selected` includes durable claims not evaluated before budget exhaustion; `checked` counts completed evaluations including safe skips; errors are separate. These are per-run counts, not durable event totals. Summing replayed logs without deduplication can double-count them.

Queue gauges are `unresolved`, `warningAge`, `reconciliationAge`, `reviewRequired`, `invalidLocalState`, `oldestUnresolvedAgeMs`. Review includes either flag only on unresolved Stripe requires_payment rows without stock release; resolved historical flags do not degrade M3 exit status. Other refund/payment review workflows need their own monitoring. ReconciliationAge counts safe expiry/retry deadlines as well as age. Gauges include held unresolved rows and persist across restarts. The queue snapshot is an operational observation, not transactionally consistent proof of financial outcome.

Exit 0 means no outstanding reported concern, 2 means degraded/backlog/budget exhaustion, 1 means startup/run failure. A disabled invocation is a failed startup rather than a healthy monitor heartbeat. Error categories are fixed strings. Aggregate-query failure is a failed run even if earlier escalation transactions committed; do not treat missing output as a clean queue.

Proposed policy, to be provisioned separately:

| Signal | Action |
| --- | --- |
| No successful/degraded completion heartbeat for 3 expected runs (initial schedule every minute) | Page infrastructure/on-call owner; inspect worker health and database access |
| Any new reconciliation escalation, or review queue nonzero without an acknowledged case | Open/page a payment-review incident; initial target acknowledgment within 15 minutes |
| Warning-age backlog persists for 2 runs | Warn payment operations; inspect delivery backlog and checkout aging, never declare failure |
| Any invalid local state or transaction errors | Alert immediately; do not mutate financial data to make the alert disappear |
| Budget exhaustion/full batches for 3 runs, or rising oldest age | Capacity/backlog alert; tune measured batch/connection budget, not financial thresholds to hide backlog |

Deduplicate alerts by environment/project/worker and incident, and ingest batch logs once by run ID. Keep aggregate labels low cardinality. Suppress repeat paging only with an acknowledged incident and owner; continue showing the backlog. Do not acknowledge/resolve incidents solely because no new row was escalated. These are proposed response targets requiring an assigned owner, retention/access policy and alert sink; no scheduler, dashboard or pager was provisioned.

## Reconciliation procedure

1. Establish the incident owner, target environment, reviewed commit and current authorization. M3 authorization is not Stripe test-mode authorization. No provider access is permitted until separately approved.
2. Use an approved **read-only** private database session to identify the held queue and relevant webhook receipts. Inspect only necessary fields. Do not dump contact/payment JSON, access keys, provider credentials or raw event bodies to logs/chat. Example review query (text only; not executed by this phase):

   ```sql
   SELECT id, created_at, total_cents,
          payment->>'status' AS local_status,
          payment->>'reconciliationRequired' AS review_required,
          payment->'paymentMonitor'->>'reason' AS reason,
          payment->'paymentMonitor'->>'runId' AS monitoring_run
   FROM voxbazaar.orders
   WHERE payment->>'provider' = 'stripe'
     AND (payment->>'reconciliationRequired' = 'true'
       OR payment->>'refundReconciliationRequired' = 'true'
       OR payment->'paymentMonitor'->>'reason' = 'INVALID_LOCAL_STATE')
   ORDER BY created_at, id;
   ```

3. Correlate order, linked intent, receipt hashes and inventory privately. Distinguish missing link, customer action still required, processing, succeeded but unrecorded, definitive cancellation, mismatched amount/currency/mode/account, prior refund/transfer, and conflicting fulfillment. Absence of a receipt is not evidence of nonpayment. An HTTP timeout is not evidence of rejection.
4. With separately approved provider/test-mode access, verify the authoritative existing PaymentIntent/charge/refund/transfer state and webhook delivery evidence. Do not create another intent, rotate an unresolved key, resend a refund or transfer, or reset the 23-hour recovery window. Collect an immutable case record without secrets.
5. Recovery writes require their own review and authorization, using a transactionally audited resolution tool/process that rechecks parent/vendor/operation state in the established lock order. Do not issue ad hoc flag-clearing SQL. Clearing a flag alone can re-enable expiry or payment resume; it is not reconciliation. A duplicate already-receipted webhook will not automatically finalize a held order. M3 intentionally supplies no new money-moving or flag-clearing endpoint; a reviewed manual resolution process/tool is still an operational prerequisite.
6. Release stock only after independently verified terminal nonpayment/cancellation and validation that it was not already released or fulfilled. Mark paid only after exact authoritative amount/currency/mode/order/intent/charge verification. Resolve any refund/transfer conflicts first. Preserve flags and reservations when uncertain.
7. Confirm final order/fulfillment/inventory/receipt consistency read-only, document the approver and evidence, and close the incident only when backlog and authoritative outcome agree. Keep scheduler/alerting active; do not hide unresolved cases by raising thresholds or disabling monitoring.

## Database and release dependencies

No migration, new table, index, grant or hosted schema change is included. M3 reuses `orders.payment` JSON and `audit_log`, parent/vendor row locks, and existing runtime grants from 0004: SELECT orders/vendor orders, UPDATE(payment) orders, vendor UPDATE privilege needed for row locking, append-only audit INSERT plus sequence USAGE. A fresh local fixture verifies these scoped grants, actual claim SQL, SKIP LOCKED, timeout rollback, concurrency and webhook races; it does not prove installed Supabase grants or full-schema/PG17 hosted behavior.

Before processing, the job verifies current_user and session_user are vb_app, rejects elevated/owner/migrator role membership (including NOINHERIT membership), and checks effective SELECT, payment UPDATE, vendor row-lock UPDATE, audit INSERT and sequence USAGE. A missing grant fails startup with a fixed public category. This gate is read-only and grants nothing. It checks required permissions and known privilege escalation paths; it is not a complete audit of all excess grants, RLS policies, object ownership, default privileges or pooler behavior. Hosted connected-role verification remains a database-team activation requirement. The queue uses pg_input_is_valid, requiring PostgreSQL 16+ (locally tested on 17).

Database-team Stage C/D and migrations 0001–0007 remain separate prerequisites. Measure the claim/aggregate plans on representative data before rollout. Due-time JSON expressions and full queue aggregates may scan many orders; a measured, separately approved partial/expression index or maintained monitoring table may eventually be needed. Do not install an index or run a migration from this worker. Maintain stable Session Pooler transactions, TLS verification, runtime connection caps and database timeouts.

Remaining limits: delayed legitimate payments can be conservatively held and need staffed review; missing/out-of-order webhooks are not the only cause of stale checkouts; timestamps depend on synchronized clocks; malformed unknown financial states outside `requires_payment` need separate reconciliation triage; and manual resolution remains separately authorized. Stripe test-mode end-to-end delivery, hosted permissions/performance, scheduler infrastructure and incident ownership are unverified here.
