# Phase 1.6 checkout reliability hardening

Review date: 2026-11-09, Asia/Irkutsk. Implementation and offline validation are complete in an isolated integration candidate. Nothing has been committed, pushed, merged, deployed or opened as a pull request. No Supabase connection, actual database write, migration, seed, expiry execution, real Stripe payment or transfer was performed.

## Integration and preservation

The candidate is `feature/checkout-reliability-phase16` at `C:\PROJECT VBAZAAR\voxbazaar\tmp\phase16-checkout-reliability`, based on `de52f03605f92d9d5edd7b09cb2e4ab2e2af1ab4`. The frontend branch's `33ace43bf957d9eb081e60037fbdc34e2cddd744` is an ancestor of this base. No branch was merged.

Before copying, both original worktrees were inspected and their uncommitted files hashed: **86 files** in the frontend worktree and **15 files** in the Phase 1 worktree. The reviewed Phase 1 fifteen-file overlay and Phase 1.5 fourteen-file integration overlay were verified against the prior evidence, then copied into the new clean worktree. The originals remain in place. Final preservation results, source hashes, changes relative to the reviewed inputs and validation logs are recorded in `PHASE_1_6_CHECKOUT_EVIDENCE.json` and `PHASE_1_6_CHECKOUT_PROVENANCE.json`.

The integration review found an important overlap: Phase 1.5's CORS source came from the older frontend base and would reintroduce wildcard-origin reflection. This candidate preserves the newer base's exact-origin rule and ports only the `Idempotency-Key` allowance. A focused regression proves even an injected wildcard cannot reflect a credentialed origin. The committed web contract snapshot remains at its base revision; new routes/errors are an explicit uncommitted overlay.

The active UI redesign branch still does not contain this integrated backend. The candidate includes the reviewed Phase 1/1.5 changes as well as Phase 1.6; the evidence separates inherited inputs from new hardening. Unrelated frontend/security/database work was not copied over or discarded. No migration files changed.

The final audit observed concurrent source drift in the original frontend worktree: `checkoutSubmission.ts` and `cart.tsx` now import a new `secureRandom.ts`, accompanied by `tests/unit/secure-random.test.mjs`. This phase did not write those originals. Their observed hashes are recorded, and they remain untouched and **excluded from this candidate**. Reconcile that secure-context/LAN-preview work explicitly before integrating; do not copy either version wholesale over the other. The original Phase 1 backend matches all fifteen starting hashes exactly; 84 of the frontend's 86 starting files still match, with the two named changes and two new files retained as concurrent work. The original branches/HEADs are unchanged.

## Files and fixes

| Area / files changed for Phase 1.6 | Detailed behavior |
| --- | --- |
| `apps/api/src/lib/checkout-safety.ts`, `payment-store.ts` | Durable expiry claims, fairness, retry backoff, timestamp validation, provider age guard, and shared create/replay/resume payment recovery. |
| `apps/api/src/routes/orders.ts` | Existing creation/replay routes use the guarded service; add authorized existing-order resume with a `200` success envelope. |
| `apps/api/src/lib/http.ts`, `env.ts` | Preserve exact-origin CORS while allowing the key; correct the old configuration comment that reservation duration guaranteed provider-key retention. |
| `apps/api/src/lib/checkout-expiry-report.ts`, `src/jobs/expire-checkout-reservations.ts` | Structured operator run summary; default CLI batch five; healthy/degraded/failed exit codes `0/2/1`. No scheduler is installed. |
| `packages/shared/src/checkout.ts`, `index.ts` | One API/UI payment-state policy: reconciliation first, paid only without released stock, expiry only after failed payment plus confirmed release, otherwise active or review. |
| `apps/web/src/lib/checkoutStorage.ts`, `checkoutSubmission.ts` | Shared-storage persistence/read-back checks; session backup for existing keys; generation-aware recovery; conflict detection; prevent an older tab or restored storage snapshot from downgrading a newer attempt. Fail closed before POST if safe persistence or Web Locks are unavailable. |
| `apps/web/src/state/cart.tsx` | Back up the bag/lifecycle to session storage too, so a previously started attempt can survive localStorage becoming unavailable. |
| `apps/web/src/views/Checkout.tsx`, `src/api/http.js` | Navigate to the existing order URL before clearing the originating bag. Resume from that URL after refresh through the authorized endpoint. Avoid confirmation for processing/paid/review orders, retry Payment Element initialization, and prioritize review over cancelled/expired/paid copy. |
| `apps/web/src/lib/apiErrors.ts`, `stripe.js` | Configuration/outage copy does not claim an existing attempt placed no order or charged nothing. Resume errors acknowledge the saved order; remove the developer configuration name from buyer-facing Stripe initialization errors. |
| `apps/api/test/checkout-safety.cases.ts`, `helpers/payment-memory-store.ts` | Stale/pruned attempts, age boundaries, authorization, concurrency, reconciliation races, cancellation commit, fairness in both directions, durable retry scheduling, abandoned claims, rollback recovery and DTO filtering. |
| `apps/api/test/checkout-expiry-report.test.ts`, `checkout-cors.test.ts`, `payment-safety.cases.ts`, `package.json` | Reporting/security regressions; update synthetic creation timestamps/provider fixtures for the stronger checks; include reporting tests in the explicit offline list. |
| `apps/web/tests/unit/checkout-submission.test.mjs`, `guards.test.mjs` | Retry persistence, blocked storage, session fallback, explicit restarts, conflicting backups, generation changes, older tabs, processing state and safe error wording. |
| `apps/web/tests/e2e/checkout-safety.test.mjs`, `buyer.test.mjs` | Real production frontend driven by local fixture responses and fake Stripe.js, including refresh, retry, processing, expiry, reconciliation and payment-loader failures. Update buyer error-copy expectation. |
| `apps/web/tests/support/browser.mjs`, `support/fixture-api/server.mjs` | Offline mode uses its own ephemeral web/API ports, proxies browser API calls only to that fixture, and blocks every other origin. Required checkout browser tests fail if they cannot run. |
| `apps/web/tests/contract/contract.test.mjs`, `checkout-safety.additive.json` | Explicit additive resume route and client-only errors; preserve the committed backend contract snapshot. |
| `scripts/validate-checkout-offline.mjs`, this report, `docs/API_CONTRACT.md`, evidence/provenance JSON | Reproducible isolated validation and handoff. The provenance contains the complete candidate file list, including inherited Phase 1/1.5 files. |

### Fairness, locking and recovery

The candidate selector no longer casts arbitrary reservation strings to timestamps. It selects due evaluations using guarded numeric scheduling fields in existing payment JSON. The service validates the actual reservation timestamp under the order lock. A malformed timestamp marks the reservation for reconciliation and permits the rest of the batch to continue. An unexpired row is scheduled for its actual due time without provider work.

Before any provider request, an eligible order gets an opaque claim token, attempt count, last-evaluation time and a two-minute next-attempt lease. A second worker rechecks that durable lease under the same row lock and skips it. After work, only the current token owner can update the schedule. A crash leaves a reclaimable lease; a delayed worker cannot overwrite its successor's schedule. No provider call is made while holding a database transaction.

Retry delays are 1, 2, 5 and then 15 minutes. `processing`/`succeeded`/`requires_capture` are deferred 15 minutes for webhook resolution, never cancelled or restocked. Ordering uses last evaluation time, falling back to creation time for untouched rows, followed by creation/ID ties. Therefore old retrying rows do not monopolize each batch, and a continuous stream of new rows does not indefinitely starve an older due retry. Claims/backoff survive process restart without a migration or process-local cursor.

The CLI defaults to five evaluations, not five guaranteed releases; a future/claimed row may produce no public action. Its structured summary includes run ID, times, processed outcomes, per-action counts and safe failure category. `retry`, `needs_reconciliation` and unknown outcomes produce degraded exit `2`; initialization/batch failure produces exit `1`. The raw provider/connection exception is not printed. Tests call the injected reporting helper, never the real job with `--run`.

### Unlinked PaymentIntent cutoff

The same original order ID, request parameters and provider idempotency key are retained. Creation/replay for an unlinked intent stops at **23 hours from original order creation**, including exact-boundary, invalid-date and substantially future-date cases. One minute of future clock skew is tolerated. The bound is checked immediately before creation and is never renewed by a retry, longer reservation, scheduler delay or worker restart.

An ambiguous old attempt is flagged for reconciliation; inventory is held and no creation/cancellation request is made for that stale unlinked attempt. A linked old intent may still be read by its exact ID, after checking order metadata, amount, currency and live/test mode. This avoids relying on a provider key that may have been pruned. Stripe documents pruning after at least 24 hours and creation of a new request if the pruned key is reused. [Stripe idempotency documentation](https://docs.stripe.com/api/idempotent_requests).

### Reconciliation and response contract

`PAYMENT_RECONCILIATION_REQUIRED` takes priority even when an order says `paid` or `failed`. An ambiguous failure without stock-release evidence is review, not expiry. `CHECKOUT_EXPIRED` is returned only after definitive termination and confirmed release. When a resume GET discovers cancellation, release is committed before the expiry error is returned; the error does not roll back the release. A reconciliation flag arriving during provider I/O prevents returning a confirmation secret.

`POST /api/orders` keeps its request fields, `201` status and `{ data: { order, accessKey, payment } }` envelope. `POST /api/orders/:id/payment` uses that same envelope with status `200`, authorized by the signed-in owning buyer or existing order access key; possession of staff read permission alone does not authorize resume. The endpoint never creates another order or stock hold. It can recover a still-safe unlinked attempt for that existing order, under the same age guard and provider key.

Open intents keep `{ mode: 'stripe', clientSecret }`. Provider-settling intents return additive `{ mode: 'stripe', status: 'processing' }` without a confirmation secret; paid Stripe replays return `{ mode: 'stripe' }`. Signed webhooks remain authoritative for the public order's paid state. New internal scheduling/claim fields are filtered from public DTOs.

### Browser retry and refresh boundary

Keys are verified by read-back before order POST. New keys and explicit expired-checkout rotations require writable **shared localStorage plus Web Locks**. A session backup can replay a previously shared key when localStorage is later blocked; it cannot originate or rotate a key that another tab cannot share. Both blocked storage and unsupported coordination fail before any order request. Conflicting same-generation backup keys also fail closed.

Key generations advance only on explicit, confirmed expiry restart. Newer persisted generations supersede older controller/storage copies. Failed persistence rolls the in-memory restart back. This prevents restored localStorage or an older open tab from silently reverting a later unresolved attempt. The bag is backed up as well as the key, so the same tab can reconstruct its scope after refresh.

After accepted order creation, the frontend navigates to the existing order/access-key URL. It clears only the originating bag, after that order reference loads; if the bag changed meanwhile, it is preserved. A refresh of the payment screen resumes that order, not another order submission. Payment client secrets are fetched into memory and are not written by this code to localStorage/sessionStorage or application recovery URLs. The existing access key remains an order bearer capability in the order URL, as before. Stripe's actual redirect/3DS behavior still needs separate test-mode validation. Failed Payment Element loading can be retried without a new order; Stripe's supported `loaderror` event is handled. [Stripe.js payment-element event definition](https://github.com/stripe/stripe-js/blob/master/types/stripe-js/elements/payment.d.ts).

Contact/address fields are not newly persisted. If a response was lost before the order ID became known, retry still requires reconstruction of the same submitted details. If its quote is unavailable or now fails inventory validation, the existing checkout UI can require support or reservation recovery before that retry is accessible. It does not automatically start another order. Clearing all browser state, changing identity/device or submitting different details cannot be treated as the same authenticated checkout intent. These limits are explicit, not an exactly-once promise across arbitrary devices.

## Actual validation

Final backend: **624 outer tests passed, 0 failed**, across 17 files. Five isolated child suites also passed: **42, 47, 88, 64 and 46** checks. The outer count includes wrapper tests; do not sum wrapper/child counts and describe them as unique cases. Final frontend unit/contract and browser totals, typecheck results, source hashes and log digests are recorded in the evidence JSON. API, web and shared TypeScript no-emit checks and a production frontend build are included. `git diff --check` and an empty migration-file diff are required final checks.

Final frontend: **65 unit/contract tests passed, 0 failed**; **12 offline browser cases passed, 0 failed, 0 skipped**. API/web/shared TypeScript checks and the production build passed. The final frontend checks were repeated after the storage changes; the passing backend run was retained because its runtime code did not change afterward.

Reproduction from this worktree with the already installed tools:

```powershell
node scripts/validate-checkout-offline.mjs 'C:\Users\PONGO AMD\.bun\bin\bun.exe' --browser
```

The runner refuses actual `.env` files, passes an allowlisted synthetic environment to children, uses the explicit offline API test list and mocks, disables telemetry, and builds with a synthetic publishable key. Build-time API requests target loopback port 1; browser tests use only their own ephemeral servers and fake Stripe.js. It does not start PostgreSQL, run migrations/seeds or execute the real expiry command. Dependencies were reused read-only; no install/lockfile update occurred. Build artifacts are validation artifacts with fake configuration, not deployment packages.

During development, the original immediate-retry assertion was updated to advance the injected clock because backoff is now intentional. A first browser attempt could not bind port 4000 and did not execute cases; the harness now uses ephemeral ports and cannot silently skip this required suite. A broad read-route mock and a damaged ellipsis in a test selector were corrected. Those attempts are not counted as passing validation. The final browser suite covers the production frontend while API/Stripe behavior is mocked; it is not a real-provider or PostgreSQL integration result.

## Infrastructure, database and Stripe dependencies

1. **Database team:** verify existing approved migration lineage, runtime permissions and private/session-capable connection policy through their separate process. This phase neither inspected hosted state nor changed SQL/schema/manifest files. Validate row/advisory-lock behavior, rollback races and the new candidate SQL in an authorized disposable PostgreSQL environment before rollout. Mock transactions are not proof of real PostgreSQL isolation.
2. **Indexes/performance:** retain the Phase 1.5 checkout-key uniqueness recommendation and inspect duplicate existing hashes before considering it. Reassess expiry index plans: the new selector admits missing/null release metadata and false/null review flags, and sorts by last evaluation time. The old exact JSON-absence partial predicate is not an exact match. A simple partial index narrowing unpaid Stripe rows may help but will not provide the full dynamic ordering; use measured plans before proposing an expression/typed-field index. Any new index or typed retry/claim schema remains a separately approved migration. No such index is installed here.
3. **Scheduler:** provision an environment-specific trigger, initially every minute with external overlap prevention, `--limit=5`, a hard runtime/shutdown budget and a staffed owner. Per-order claims provide correctness during overlap; scheduler concurrency controls capacity. Configure bounded database statement/lock timeouts on the approved worker connection. Five missing-intent recoveries can consume about 120 seconds of provider timeout budget, so use measured limits and an external deadline, not a one-minute assumption.
4. **Observability/recovery:** consume structured run summaries and nonzero/degraded exits. Add heartbeat, age/backlog, retry and reconciliation alerts; track processing orders and missing webhooks separately. Review ambiguous failed-without-release historical rows as well as explicit reconciliation flags. Claims recover crashes, but a scheduler/alert sink and manual reconciliation are still required. No host, cron, cloud function, lock service or monitor was provisioned.
5. **Webhooks and provider:** separately authorize Stripe **test-mode** scenarios for creation/retry, 3DS/redirect refresh, processing/success/cancellation races, webhook retry/signatures and replay after interruption. Verify metadata, amount/currency/mode and provider request timeouts against that approved environment. No payment, refund, transfer or provider account was contacted in this phase.
6. **Frontend release:** approve the supported browser/storage policy, exact CORS origins and proxy forwarding of `Idempotency-Key`. Redact order access-key URL parameters in infrastructure logs. A coordinated backend/frontend release is needed for the additive resume/processing contract. Rebuild with separately approved runtime configuration; the fake validation build must not be deployed.

Remaining limits: user-cleared storage/different devices or changed details form new intents; session-only storage cannot begin a new one; unknown-order response loss may need original details and support if quoting is unavailable; processing payments depend on reliable signed webhooks and monitoring. Checkout requires HTTPS/localhost and the documented browser APIs; the concurrently observed LAN-preview/secure-randomness fix must be reconciled before integration. The nested worktree's build may warn about workspace trace-root inference; it does not invalidate compilation/tests, but release packaging should use a clean dedicated checkout and approved tracing settings. No browser automation failure was hidden as a skipped pass.

## Review and Phase 2 gate

All identified Phase 1/1.5 code blockers in this scope have concrete fixes and offline regression coverage. The integration candidate is ready for review. Keep it isolated until its combined Phase 1/1.5/1.6 diff and evidence are accepted. With explicit approval, reconcile the concurrent `secureRandom` changes and re-run the checks, commit the reviewed candidate on its own branch, then plan integration against the preserved dirty UI/security work; do not blindly replace or automatically merge that worktree.

**Final recommendation: BLOCKED for the Phase 2 handoff/checkout rollout until this candidate is accepted and the database, scheduler/monitoring and Stripe test-mode dependencies above are satisfied through separately authorized work.** This is a release-evidence/integration gate, not a failed offline test. No Vendor Payout Hold implementation was started. Stop at Phase 1.6 for review.
