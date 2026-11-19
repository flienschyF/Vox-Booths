# M3 payment monitoring: integration report

Prepared 2026-11-10. Branch `feature/m3-payment-monitoring` (local only), based on Unified Checkout PR #54 head `3d58a2ec1973e21980158bd4f0e3e59c1287db65`.

**Recommendation: GO for integration review. BLOCKED for activation.** M3 stays disabled by default. Nothing in the API, routes, startup, package scripts or CI runs it. Activation needs the dependencies below and separate approval.

## Provenance

- Reviewed patch: `m3-review-fixes-full.patch`, SHA-256 `1bb2bcfe0bc1ade03223519a852a4b06e57156861885a90cffe888056876061b`, applied unchanged with `git apply` to the PR #54 head.
- The patch excludes `docs/PHASE_M3_PAYMENT_MONITORING_EVIDENCE.json` so it doesn't hash itself. That file was copied byte-for-byte (SHA-256 `be6f09c68fc919abde5913f816e4dc5f9773b8ad951acaef4172023a1033cbf3`).
- The 20 reviewed files are byte-identical to the independently re-reviewed M3 workspace. This report is the only addition.
- No migrations, schema, grants or frontend source. Payment, refund, transfer, payment-store, payment-policy and database-client code are unchanged from PR #54.
- Independent re-review verdict: GO FOR INTEGRATION REVIEW (F1, F3, F5, F6 and F7 fixed; F2 mitigated; F4 fixed for the monitor).

## Remaining nonblocking findings

| ID | Severity | Finding | Recommended follow-up |
|---|---|---|---|
| F2 | Rollout gate | **Card-only payments are not enforced in code.** `paymentIntentParams` still sends `automatic_payment_methods: { enabled: true }`. While the expiry job runs on schedule, its retry deadline holds off escalation of a payment that is still processing (re-review: no hold over 24 hours, and the later success settled as paid). If the expiry job stops, the hold follows its last retry deadline. | Before activation, enforce and verify the allowed payment methods, or approve a design for delayed methods. Version any change to the PaymentIntent request so existing intents can still be recovered. |
| F4 (residual) | Low | **The webhook's held-cancellation audit entry has no order ID.** `stripe-webhooks.ts`: "Cancellation received while payment reconciliation is required; reservation preserved". The monitor's own warning and hold entries do include the order ID. | Include `Order ${order.id}` in that entry, as other payment audit entries already do. `audit_log` is private; public summaries stay free of identifiers. |
| N1 | Low | **A corrupt far-future `expiryNextAttemptAtMs` holds off escalation indefinitely.** The order isn't counted as invalid; it shows only as warning-age backlog. Only the expiry job writes this field, so it takes a bug or a manual edit to happen. | Treat a retry timestamp later than the reservation end, or later than now plus the 30-minute allowance, as `INVALID_LOCAL_STATE`. |

Also note: the worker validates its reconciliation threshold against `CHECKOUT_RESERVATION_MINUTES` from its own environment. Configure it with the API's value. Each order's stored reservation end still protects it if the two differ.

## Verification on this branch

These ran in the integration worktree, with no `DATABASE_URL`, Stripe keys or `PAYMENT_SAFETY_ENABLED` set.

| Check | Result |
|---|---|
| `node scripts/validate-checkout-offline.mjs <bun> --browser` | `allPassed: true` |
| Backend offline (`test:offline`) | 629 pass / 0 fail, 19 files. Isolated child suites: M3 39, existing 42 / 47 / 88 / 66 / 46. |
| TypeScript: API, web, shared | Pass |
| Web unit and contract | 74/74 |
| Production build (synthetic `pk_test_` placeholder, unreachable API URL) | Pass, 41/41 pages |
| Checkout browser suite / all browser suites (`VB_OFFLINE_BROWSER=1`) | 15/15 / 53/53, 0 skipped |
| M3 PostgreSQL 17.11 (new private loopback cluster, binary hashes verified) | 15/15, restricted runtime role |
| Checkout PostgreSQL 16 (new private loopback cluster) | 3/3 |

Counts from the outer test wrappers and the child suites are not additive. The fixture DDL is minimal: no application migration, seed or reset ran. No hosted database, Supabase, Stripe or Shippo connection was made. These checks do not prove the hosted schema, RLS, TLS, the pooler or performance.

To reproduce:
- **Offline and browser:** from the repository root, `node scripts/validate-checkout-offline.mjs <bun> --browser`. Then, in `apps/web`, run `node --test --test-concurrency=1 "tests/e2e/*.test.mjs"` with `NODE_ENV=production` and `VB_OFFLINE_BROWSER=1`.
- **PostgreSQL:** `node scripts/validate-checkout-postgres.mjs <bun> --monitor` uses the PostgreSQL 16 binaries by default. For 17.11, run a copy with the binary path pointed at the hash-verified 17.11 release in `apps/api/db/pg17-release.json`, as the M3 evidence describes.

## Activation dependencies

1. **Scheduler.**
   - Run the worker on an external schedule, initially every minute, with a small batch (`--limit=25 --budget-ms=20000`).
   - Allow one instance at a time, with a supervisor hard deadline above the budget plus query and close time.
   - The checkout expiry job must be scheduled and healthy first. M3's 30-minute allowance assumes its 15-minute maximum backoff and 2-minute lease; revisit the allowance if either changes.
2. **Monitoring and alerts.**
   - Heartbeat on completed runs.
   - Alert on exit code 1 (failed run) and exit code 2 (degraded), and on warning-age, review, invalid-data and capacity backlogs.
   - Ingest each run's log once, by run ID.
   - Active refund-review rows on paid orders are no longer in M3's review gauge, so monitor them separately.
3. **Reconciliation ownership.**
   - A named, staffed owner with acknowledgment targets.
   - A reviewed, audited resolution tool. M3 provides no endpoint that moves money or clears flags, and ad hoc SQL to clear flags is not permitted.
4. **Database readiness.**
   - Supabase Development migrations 0001–0007 and Stage C/D verification, through their separate approvals.
   - Hosted checks of the connected `vb_app` role, RLS, TLS and Session Pooler behavior. The worker's startup check confirms the required privileges but does not audit extra grants.
   - PostgreSQL 16 or later (the queue uses `pg_input_is_valid`); the hosted target is 17.
   - Query plans and capacity for the claim and queue scans. Any index must come through a separately approved database-team migration.
5. **Authorized Stripe test mode.**
   - A separately approved test-mode run to verify webhook delivery, late success after a hold, and cancellation on a held order.
   - Card-only enforcement (F2) verified before M3 is enabled in any environment.

## Boundaries

No commit, push, PR, merge, deployment, activation, migration, Supabase, Stripe or Shippo access was performed while preparing this branch.
