# Phase M3: payment monitoring and recovery escalation

Updated 2026-11-10 after independent review findings F1-F7 (Asia/Irkutsk). See M3_REVIEW_FIXES.md for current results; the original verification below is historical. **GO for independent review of the offline implementation; BLOCKED for hosted activation.** No automatic recovery of money or inventory is introduced.

## Verified baseline and scope

PR #54 was OPEN, non-draft and MERGEABLE at head 3d58a2ec1973e21980158bd4f0e3e59c1287db65 on feature/unified-checkout-integration. Its CI verify check was SUCCESS, completed 2026-11-09T14:30:16Z: https://github.com/flienschyF/VoxBazaar/actions/runs/42635079607/job/129220988983 . Read-only remote branch lookup matched the same SHA; remote main remained de52f03605f92d9d5edd7b09cb2e4ab2e2af1ab4.

Implementation is uncommitted in the new detached worktree C:/PROJECT VBAZAAR/voxbazaar/tmp/payment-monitoring-m3. The reviewed PR worktree is still clean at its original head. No PR changes, commits, pushes, merges or deployments occurred. 1002 original file hashes across the earlier UI/checkout worktrees still match their recorded provenance. Original uncommitted work is preserved.

No migration-file, frontend-source or shared-package diff exists. Core payment services, refund/transfer recovery, payment store/policy, database TLS client and frontend crypto/retry code match the reviewed base byte-for-byte.

## M3 behavior

- Disabled by default and explicit operator invocation only. Configurable warning/reconciliation/recheck defaults are 60/180/15 minutes. The worker needs only its separately authorized runtime database configuration; no JWT, email or Stripe secrets are needed. Migration credentials are refused.
- This is local-state detection, not provider reconciliation. It cannot tell whether an unresolved order reflects delayed processing, an abandoned checkout or missing webhook delivery. Age never declares payment failure, success, cancellation or expiry.
- Atomic SKIP LOCKED claims store an internal random token, last-check time and 120-second lease. Parent-order/vendor locks revalidate state and ownership. Leases, fencing, last-evaluation ordering and bounded transactions support concurrency, restart, rollback and starvation recovery. Malformed or implausibly distant retry timestamps cannot indefinitely suppress monitoring.
- Only Stripe requires_payment rows without a release or review flag are candidates. Before escalation the worker validates local creation time, linked-intent format, bounded integer totals, vendor aggregates and unfulfilled vendor states. Invalid data creates a persistent operator alert and deferral, not a speculative financial flag.
- Warning persists once. After the age threshold AND stored reservation expiry plus 30 minutes AND any expiry retry plus its two-minute lease, a still-valid unresolved order gets reconciliationRequired=true and internal escalation metadata/audit marker. Its requires_payment status, stock, vendor status, provider identifiers and existing keys remain unchanged. No intent, refund or transfer is created; no reservation is released.
- Before escalation, valid signed success still settles normally. After escalation, delayed success preserves the existing review hold and records its charge. The targeted webhook change prevents delayed cancellation from releasing any reconciliation/refund-review hold. Unheld definitive cancellations retain the existing exactly-once release path. Duplicate receipts, amount/mode/signature checks and out-of-order terminal guards remain covered.
- Existing expiry and payment-resume gates block escalated orders. Existing refund/transfer gates reject held outcomes. M3 does not call these workflows or the provider and never clears a review flag.
- payment.paymentMonitor is server-only. The existing order response contract and UI are preserved. Structured JSON contains only allowlisted counters, gauges, timestamps, threshold values, a generated run ID and fixed status/category fields. No order/intent/charge/event IDs, keys, contact data, raw payloads or raw errors are logged in M3 summaries.

Queue gauges persist across restarts: unresolved, warningAge, reconciliationAge, reviewRequired, invalidLocalState and oldestUnresolvedAgeMs. Batch counters report selection/evaluation/new warnings/new escalations/invalid/skipped/errors separately. Failed or degraded runs cannot masquerade as a healthy queue merely because no new escalation occurred.

## Actual verification

| Check | Final result |
| --- | --- |
| Backend offline | **629 outer pass / 0 fail**, 19 files; all isolated children pass: M3 **27**, existing **42 / 47 / 88 / 66 / 46** |
| API/web/shared TypeScript | **PASS** |
| Frontend unit/contract | **74 pass / 0 fail / 0 skipped** |
| M3 local PostgreSQL 17.11 | **10 checks PASS**, scoped runtime grants, actual CTE/JSON updates, eight-worker race, SKIP LOCKED fairness, crash lease, real lock timeout, invalid-data fairness, webhook race, held cancellations, corrupt scheduling and queue aggregates |
| Existing checkout PostgreSQL 16.15 | **3 checks PASS**, expiry selection, actual parent locks and concurrent exactly-once cancellation/stock restoration |
| Patch/source checks | git diff --check PASS; patch applies to the exact reviewed base; reviewed PR worktree and original source hashes unchanged |

Backend outer counts contain subprocess wrappers; do not sum them with children as unique cases. Existing checkout and M3 fixtures use new loopback-only native clusters, minimal fixture DDL and mocks. No versioned migration, seed or reset ran. Both final clusters have verified stop exits and no postmaster.pid. Earlier development fixture runs were also stopped.

The original local harness targets installed PG16. For the final M3 run an ignored adapter selected the existing PG17.11 binaries after verifying initdb/pg_ctl/postgres hashes against the committed profile. No download/install occurred. This is actual PG17 SQL/locking evidence, not hosted Supabase permission, TLS, pooler or full-schema proof.

During development, TypeScript caught the UUID template-literal inference and the new web worktree needed its own shared-package dependency link. A stale-worker test initially expected a fencing skip, but the earlier batch-budget guard correctly stopped it first; that assertion was corrected and a separate fencing case added. These earlier attempts are retained in local logs and are not counted as passing final runs. No financial source behavior was weakened to satisfy a test.

No production build/browser run was needed for this backend-only change; unchanged frontend source passed unit/contract and TypeScript checks. See PHASE_M3_PAYMENT_MONITORING_EVIDENCE.json for exact final logs and SHA256 hashes.

## Scheduler, monitoring and database dependencies

Nothing was scheduled, deployed or connected. Proposed initial cadence is every minute with a small batch and external overlap control for capacity; row leases provide correctness during overlap. All worker queries use transaction-local lock_timeout=1s and statement_timeout=5s. The default 20-second batch budget is soft: allow a current query, queue snapshot and connection close, and use a separately configured supervisor hard deadline/grace period. A killed or timed-out worker leaves durable retry ownership, not a fabricated failure outcome.

Provision an environment-scoped heartbeat, deduplicated log ingestion, review/backlog/invalid/error/capacity alerts, restricted retention and a staffed incident/reconciliation owner. Persistent review/invalid gauges must drive alerts, not only new-escalation counters. The runbook proposes escalation/acknowledgment targets and a private read-only triage query; none was provisioned or executed against hosted infrastructure.

No new schema/index/grant/migration is required. The worker reuses orders.payment JSON and audit_log, with existing runtime grants for SELECT, UPDATE(payment), vendor row locking, audit INSERT and sequence USAGE. Local restricted grants pass; hosted installation remains unverified. Supabase Development migrations 0001–0007 and Stage C/D verification are still separate prerequisites. Measure candidate/aggregate query plans and pool capacity before rollout; any index proposal is a separately approved database-team migration, never an M3 startup action.

## Remaining risks and gate

1. Hosted migrations/role/session/TLS evidence is blocked. This local implementation does not authorize database access, apply or settings changes.
2. Stripe test mode remains unauthorized and untested end-to-end. M3 neither needs nor calls Stripe. Future provider inspection/webhook delivery testing needs separate approval.
3. Slow/deferred methods are restricted before activation; current automatic payment methods do not establish a card-only guarantee, so activation remains blocked. Invalid/legacy financial states outside requires_payment need separate triage. Timestamp accuracy and synchronized clocks matter.
4. Reviewed manual resolution is still required: authoritative provider evidence, locked/audited payment/inventory/receipt/refund/transfer checks and explicit approval. There is no new flag-clearing or money-moving endpoint. Simply clearing a hold or replaying an already receipted event is not safe reconciliation.
5. JSON scheduling and aggregate scans may need separately reviewed indexes/materialized monitoring at scale. Local fixture tests do not establish production performance or full hosted privileges.
6. Scheduler/alert delivery is not transactional with an escalation commit. Durable queue gauges support recovery but need reliable supervised runs and deduplication by run ID.

**Recommendation: GO for independent code review; BLOCKED for activation/release until review, database readiness, operational ownership and separately authorized environment checks are complete.** Stop at M3. No PR or hosted action is authorized by this report.

## Exact files changed against PR #54 head

| File | Purpose |
| --- | --- |
| apps/api/.env.example | disabled-by-default monitoring settings |
| apps/api/package.json | explicit offline discovery for M3 suites |
| apps/api/src/jobs/monitor-payments.ts | explicit worker CLI; refuses migration credentials; no JWT/Stripe dependencies |
| apps/api/src/lib/checkout-safety.ts | exclude nested monitoring metadata from existing public DTOs |
| apps/api/src/lib/env.ts | expose validated M3 configuration without starting a worker |
| apps/api/src/lib/payment-monitor-config.ts | pure bounded threshold and feature-flag configuration |
| apps/api/src/lib/payment-monitor-store.ts | bounded SQL transactions, SKIP LOCKED leases and queue aggregates |
| apps/api/src/lib/payment-monitor.ts | local validation, escalation, claim fencing and safe summary reporting |
| apps/api/src/lib/stripe-webhooks.ts | preserve review-held reservations on delayed cancellation |
| apps/api/test/checkout-config.test.ts | configuration defaults, bounds and ordering tests |
| apps/api/test/checkout-safety.cases.ts | real order DTO filtering regression for monitor fields |
| apps/api/test/helpers/payment-monitor-memory-store.ts | isolated durable claim/queue model |
| apps/api/test/payment-monitor-job.test.ts | inert/default-disabled CLI and credential separation checks |
| apps/api/test/payment-monitor-postgres.integration.ts | actual SQL, restricted runtime grants and concurrency integration fixture |
| apps/api/test/payment-monitor.cases.ts | 27 monitoring, webhook, restart, race, timeout and privacy cases |
| apps/api/test/payment-monitor.test.ts | isolated child-suite entry point |
| docs/PAYMENT_MONITORING_M3_RUNBOOK.md | activation, counters, alert policy and controlled reconciliation procedure |
| docs/PHASE_M3_PAYMENT_MONITORING.md | implementation assessment and exact file manifest |
| docs/PHASE_M3_PAYMENT_MONITORING_EVIDENCE.json | provenance, log hashes, results and restrictions |
| scripts/validate-checkout-postgres.mjs | optional M3 fixture selection; original checkout fixture preserved |

Runbook: PAYMENT_MONITORING_M3_RUNBOOK.md. Complete unstaged/new-file review patch: ../tmp/m3-review.patch. Evidence: PHASE_M3_PAYMENT_MONITORING_EVIDENCE.json. Temporary fixtures, dependency links, logs and patch-check indexes are ignored and not part of the change.
