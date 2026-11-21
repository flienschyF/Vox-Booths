# Phase 1.5 checkout integration review

Review date: 2026-11-09 (Asia/Irkutsk). Implementation is local and uncommitted. No branch merge, commit, push, pull request, migration, seed, schema change, expiry execution, hosted connection or live payment request was performed.

## Worktree boundaries

| Worktree | Branch / HEAD | Starting status and treatment |
| --- | --- | --- |
| `C:\PROJECT VBAZAAR\voxbazaar` | `feature/ui-ux-redesign` / `33ace43bf957d9eb081e60037fbdc34e2cddd744` | Dirty before this task: API/environment/database/security/workflow changes, `Home.tsx`, public assets, documentation and scripts. Preserved. Phase 1.5 edits are confined to previously clean checkout/client/cart/CORS/test files and new files. |
| `C:\PROJECT VBAZAAR\voxbazaar-p0-checkout-safety` | `feature/p0-checkout-safety` / `de52f03605f92d9d5edd7b09cb2e4ab2e2af1ab4` | Dirty: nine tracked changes and six untracked Phase 1 source/test files. Reported before work. Left untouched; reviewed and tested from a temporary source copy. |

Phase 1 is not committed on its branch. The frontend worktree does not contain that backend implementation. Shipping this frontend against its current backend alone does **not** provide server idempotency. Later integration must explicitly select the reviewed Phase 1 files and the additive CORS change; no automatic merge was attempted.

## Changed files

| File | Purpose |
| --- | --- |
| `apps/web/src/lib/checkoutSubmission.ts` | Shared submission controller, intent fingerprints, persisted UUIDs, synchronous single-flight guard and explicit expired-checkout restart. |
| `apps/web/src/api/client.js` | Carry request headers unchanged through authentication refresh/retry. |
| `apps/web/src/api/http.js` | Send `Idempotency-Key` on order creation; bound each request to 30 seconds. Optional second argument preserves other callers. |
| `apps/web/src/state/cart.tsx` | Persist a bag lifecycle identifier; rotate on actual bag changes and clearing, so a subsequent intentional purchase can use a new key. Legacy bags have a stable initial identifier. |
| `apps/web/src/views/Checkout.tsx` | Immediate submit/payment guards, disabled fields while submitting, loading/error/retry states, explicit reservation restart, payment-loader retry, and payment-status refresh. Failed orders no longer show a paid success message or a “Total paid” label. |
| `apps/web/src/lib/apiErrors.ts` | Buyer-facing checkout messages retain error status, code and field details. Uncertain outcomes do not claim no order exists. |
| `apps/api/src/lib/http.ts` | Allow the new header for existing approved CORS origins. |
| `apps/api/test/checkout-cors.test.ts` | Offline allowed/disallowed origin regression checks. |
| `apps/web/tests/unit/checkout-submission.test.mjs` | Duplicate submits, immutable request capture, retry/remount persistence, independent tabs/intents, intent changes, errors, success and explicit expiry restart. |
| `apps/web/tests/unit/api-client.test.mjs` | Verify headers/body/DTO through authentication refresh and lost-response recovery over the actual HTTP adapter with mocked fetch. |
| `apps/web/tests/contract/checkout-safety.additive.json` | Clearly identified hand-reviewed Phase 1 error-code addition; committed contract snapshot remains unchanged. |
| `apps/web/tests/contract/contract.test.mjs` | Include that explicit additive contract in existing error-code checks. |
| `apps/web/tests/e2e/checkout-safety.test.mjs` | Local browser scenarios for rapid submission, lost responses, reloads, expiry, payment errors, processing and paid confirmation. Stripe.js is a local fake. |
| `apps/web/tests/support/browser.mjs` | Optional `VB_OFFLINE_BROWSER=1` blocks non-loopback browser requests before navigation. |
| `docs/PHASE_1_5_CHECKOUT.md` | Implementation, evidence, readiness assessment and operational/database handoff. |
| `docs/PHASE_1_5_CHECKOUT_EVIDENCE.json` | Source hashes and final validation results. |

Temporary validation runner and source copies are under ignored `tmp/`. No dependency installation or package/lockfile change was needed. The installed dependencies require access outside the sandbox; validation used that approved access and an allowlisted synthetic child environment.

## Frontend behavior and API compatibility

1. Wait for cart hydration and session restoration. On submit, capture the exact JSON body and scope it by API environment, buyer/guest and persisted bag lifecycle.
2. Hash the canonically ordered scope/body with SHA-256. Persist a cryptographically random UUID for that fingerprint in localStorage. Separate fingerprints use separate records, so another tab cannot overwrite an unresolved intent's key. No raw contact/address data, order access key or payment client secret is added to this storage. There is no automatic time-based key expiry.
3. A synchronous controller guard shares the same Promise for identical concurrent submissions. A changed submission while another request is pending is rejected. The page also uses a synchronous ref guard, independent of React rendering. With Web Locks and writable localStorage, tabs selecting the same persisted intent share the key; the backend advisory transaction lock remains authoritative for duplicate orders and stock holds.
4. Preserve the key and captured body for network failures, uncertain provider outcomes, validation/rate-limit errors and authentication retries. Reloads can recover the key when the same details and bag lifecycle are reconstructed. Form details are not automatically persisted by this change.
5. Changing submitted items, variant, personalization, quantity, delivery, contact/address, buyer, API environment or bag lifecycle selects another intent/key. Returning to a previously unresolved exact fingerprint recovers its original key. Cart no-op mutations do not rotate its lifecycle. A completed purchase clears the bag with a new lifecycle, allowing another intentional purchase of identical products.
6. Do not automatically rotate on an uncertain error. `CHECKOUT_EXPIRED` offers “Start a new checkout”; only that explicit action rotates the key for unchanged details. Concurrent restart clicks share one rotation. A mismatch error asks the buyer to review their details.
7. Successful creation preserves `{ order, accessKey, payment }`. A Stripe checkout opens its existing Payment Element; a paid/no-charge replay goes to the existing order. Payment confirmation retries reuse that PaymentIntent. Paid success copy appears only after the order DTO says `payment.status = paid`; pending confirmation offers a manual refresh.

Request body, route, success envelope, status handling and response DTOs remain unchanged. The new header and optional client argument are additive. The CORS fix is necessary when `NEXT_PUBLIC_API_URL` uses a separate approved origin; same-origin rewrites already forward the header.

Storage/Web Locks limits: without writable storage, only the current controller's in-memory retry protection remains. Without Web Locks, cross-tab key selection is best effort; simultaneous first submissions from independent tabs cannot be guaranteed to choose the same key. Browser storage eviction/clearing, a different device, a changed buyer identity, or an intentionally changed checkout can produce another order. These are not an exactly-once guarantee across devices. Fingerprint records are retained to preserve uncertain retries; a bounded, outcome-aware retention policy is a future dependency, rather than silently expiring potentially unresolved keys.

Existing payment recovery limitation: the bag is cleared once the create-order response is accepted, and Payment Element state remains in memory. Reloading that payment screen does not reconstruct the Payment Element automatically. The existing session order reference remains available; a full resume-payment flow needs separately reviewed backend support/UX. No payment secrets were added to persistent browser storage.

## Validation and review findings

Final results and hashes are recorded in `PHASE_1_5_CHECKOUT_EVIDENCE.json`. The temporary runner copies only allowlisted source/configuration directories, excludes `.env`/uploads/build directories, and supplies synthetic loopback database settings with empty provider credentials. It invokes only the explicit offline test list, CORS tests and TypeScript; the optional browser stage builds with a synthetic publishable key and blocks all non-loopback browser requests. It does not invoke a database runner, migration, seed or expiry job. Offline fixtures may exercise migration logic against in-memory fake clients; no real schema is changed.

The first disposable-copy run omitted the committed trust-policy JSON fixture: 601 outer tests passed and 12 fixture-read tests failed. Copying that reviewed nonsecret policy fixture resolved those failures. Sandbox TypeScript attempts could not read installed declaration files; approved dependency access resolved that environment issue. TypeScript then caught a new Web Locks generic return type mismatch, which was fixed before final validation. These failed attempts are not counted as passes.

Final validation: web unit/contract **54 passed, 0 failed**; Phase 1 API **613 outer tests passed, 0 failed**, plus five passing isolated child suites of **42, 47, 88, 38 and 46** tests; CORS **2 passed, 0 failed**; offline checkout browser **4 passed, 0 failed, 0 skipped**. API and web TypeScript no-emit checks passed, the production web build passed, and `git diff --check` passed. Do not add wrapper and child counts together and call them unique test cases. The first browser run passed its full payment scenario but two tests used an ambiguous selector matching site search forms; corrected checkout selectors passed on rerun against the same production build.

The reviewed Phase 1 suite covers concurrent order submissions, request fingerprint conflicts, stock reservation/release, uncertain provider outcomes, signed-webhook linking, cancellation/payment races, concurrent expiry workers and DTO filtering. Passing mocks provide regression evidence; they do not prove PostgreSQL advisory-lock behavior, deployed proxy header forwarding or real provider semantics. Those validations remain separately authorized dependencies.

## Reservation expiry scheduling proposal (not installed or enabled)

The existing entry point is `apps/api/src/jobs/expire-checkout-reservations.ts`. Without `--run` it prints usage. With `--run [--limit=25]` it calls the service once, prints an array of `{ orderId, action }`, then exits zero even when individual actions are `retry` or `needs_reconciliation`. It has no scheduler, global ownership lock, retry history, cursor, structured run summary or heartbeat.

The service rechecks eligibility under order locks and releases stock only after Stripe cancellation is confirmed. Concurrent worker/webhook paths are covered by in-memory regressions. Provider calls occur outside database transactions; keep that property.

Recommended operational contract, for a subsequent approved implementation:

| Concern | Proposed behavior / dependency |
| --- | --- |
| Trigger | External scheduler every 60 seconds (UTC), initially one worker per environment; scheduler overlap policy forbids overlapping runs. Never attach this job to API startup or the migration runner. |
| Ownership | Also acquire a nonblocking session advisory lock on a dedicated database connection for the entire run; reserve a negative bigint in a documented job namespace, separate from positive checkout key lock IDs. Failure to acquire means a logged `skipped_overlap`. Drop/loss of that connection must stop new work. Do not keep a SQL transaction or order row lock open during Stripe calls. |
| Runtime | Start at five orders per bounded run, not an unexamined batch of 100. A missing-intent recovery can require three provider calls, each currently bounded to eight seconds: five orders can consume roughly 120 seconds before database overhead. Propose a 150-second work budget, 15-second shutdown grace and 180-second external timeout, with a heartbeat every 30 seconds. Measure before increasing throughput. Per-query/lock timeouts and connection shutdown must also be bounded. |
| Recovery | At-least-once invocation; crashes release the session lock. A new run rereads payment state and uses existing per-order Stripe idempotency keys. Persist retry/scan progress before relying on automatic catch-up. Never release inventory just because a timeout elapsed. |
| Fairness | Add cursor/claim eligibility and bounded backoff (for example 1, 2, 5, 15 minutes with jitter) per unresolved order. The present oldest-first `LIMIT` query can return the same `processing`/`retry` orders forever and starve newer expiries. Simply rerunning the current command or increasing the limit does not solve this. Durable claims/next-attempt state or scheduler-owned durable cursor storage require a separate implementation/design review. |
| Provider horizon | Before replaying creation for an **unlinked** intent, enforce an age cutoff with safety margin (proposed 23 hours from order creation), and route older ambiguous orders to reconciliation. Apply the same guard to checkout replay, not only the scheduled worker. Stripe can prune v1 keys after 24 hours, after which the same key can create a new object. The configured reservation maximum below 24 hours does not protect against scheduler downtime or backlog. [Stripe API documentation](https://docs.stripe.com/api/idempotent_requests). |
| Terminal and in-progress outcomes | `released` and `none` finish; `payment_in_progress` awaits signed webhook/reconciliation and must not monopolize the candidate list; `needs_reconciliation` creates an operator case; `retry` schedules backoff. Do not recancel a payment in `processing`/`succeeded`/`requires_capture`. |
| Logging | One JSON run summary: run ID, scheduled/start/end timestamps, duration, candidate/processed counts, per-action counts, backlog count/oldest age and exit category. Per-order logs: run ID, order ID, action, attempt count and a bounded safe error category. Exclude emails, addresses, keys, URLs containing credentials, client secrets and raw provider errors. Existing audit entries remain the durable business record. |
| Exit status | Future wrapper: `0` for a healthy completed/overlap-skipped run, a documented degraded code for retries/reconciliation, and nonzero for initialization/DB/provider/timeout failure. The scheduler must parse action summaries while the current CLI always returns zero for per-order failures. |
| Monitoring | Alert on no successful heartbeat/run for five minutes, overdue stock reservations older than ten minutes after expiry, rising backlog or retry rate, any reconciliation-required order, worker timeout, lock-owner loss, and unlinked reservations approaching 20 hours. Track payment-in-progress age separately from cancellable backlog; missing webhook delivery needs its own alert and recovery owner. Initial thresholds are proposals, to be tuned against measured volume. |
| Outage runbook | Stop automatic unlinked-intent replay near the age cutoff; inspect order/intent identity and signed webhook receipts, cancel only an exact verified intent, and reconcile before restocking. After recovery, drain with bounded claims/cursors and per-order rate limits. Never bulk-release solely by local order age. |

Operational dependencies: approved scheduler/worker host and owner; least-privilege runtime DB identity and session-capable connection; approved environment-specific Stripe credentials and payment-safety configuration; reliable clock; signed webhook delivery/retry and receipt retention; durable scheduling/claim state; log/metric sink, alerts and staffed reconciliation process. Runtime must have no migration role. This phase provisions none of these and stores no credentials.

Additional rollout blocker from source review: `replayCheckout` currently returns `CHECKOUT_EXPIRED` for an unpaid order with `reconciliationRequired`, even when no cancellation/stock release has been confirmed. The frontend cannot distinguish that response from genuine expiry. Before rollout, the backend must return `PAYMENT_RECONCILIATION_REQUIRED` for ambiguous/review states and reserve `CHECKOUT_EXPIRED` for a definitively ended checkout. Otherwise an explicit frontend restart could open another checkout while the original payment still needs reconciliation. Add a focused offline regression for that distinction in the Phase 1 follow-up. The unchanged Phase 1 regression suite does not cover this missing assertion.

## Database-team handoff (recommendations only)

The following are review sketches, **not migrations** and not executed SQL. Use the approved private application schema and the team's migration procedure. The application change adds no columns or tables.

| Candidate | Purpose and review requirements |
| --- | --- |
| Unique expression B-tree on `voxbazaar.orders ((payment->>'checkoutKeyHash'))` | Accelerates the Phase 1 equality lookup and adds a database uniqueness backstop. Default distinct NULL semantics allow unlimited legacy/no-header orders. Review whether a partial variant with `WHERE payment->>'checkoutKeyHash' IS NOT NULL` is preferable, and prove the actual parameterized lookup uses it. Do not replace the transaction advisory lock. Inspect duplicate nonnull hashes first; resolve them explicitly rather than deleting rows. |
| Partial B-tree on `voxbazaar.orders (created_at, id)` | Match the current expiry selector's stable order. Exact predicate: `payment->>'provider' = 'stripe' AND payment->>'status' = 'requires_payment' AND payment->'stockReleasedAt' IS NULL AND payment->'reconciliationRequired' IS NULL`. This narrows and orders the scan; it does **not** make the dynamic expiry expression a range-index lookup or fix starvation. |
| Future due-time/claim index | If approved later, use a typed due timestamp and retry/claim fields, with an index aligned to the new eligibility/order query. The current `COALESCE((payment->>'reservationExpiresAt')::timestamptz, created_at + make_interval(mins => configured_minutes))` depends on parsing/configuration. Do not propose `now()` in an index predicate, or declare a timezone-sensitive parser immutable to force an index. PostgreSQL requires immutable index functions/operators. [PostgreSQL 17 documentation](https://www.postgresql.org/docs/17/sql-createindex.html). |

Before authoring a migration, the database team must:

1. Review the exact Phase 1 source hashes, uncommitted changes and migration lineage. Confirm which existing payment-safety/integrity migrations are approved/applied through their separate process; this task did not inspect hosted state.
2. Confirm nonnull checkout key hashes are unique and correctly formatted. Check reservation timestamp format and JSON absence versus JSON `null`/`false`: the current selector uses JSON `IS NULL`, which is not equivalent to testing all falsey values. Malformed expiry text can fail the whole candidate query; normalize/validate only through a separately approved change.
3. Review index names/definitions, cardinality, plan and write overhead against representative data, including the exact bound-parameter query and configured legacy reservation duration. Existing buyer/vendor-order/refund indexes do not cover checkout-key equality.
4. Choose ordinary versus concurrent index creation under the team's migration policy. Concurrent creation cannot run inside a transaction and may leave an invalid index after failure; plan inspection/recovery/rollback accordingly. No manifest/checksum or approved migration was edited here.
5. Validate real uniqueness, transaction advisory locking and stock-release races in a separately authorized disposable PostgreSQL environment; approve scheduling/storage changes separately. Report evidence to the application team before rollout.

## Readiness and Phase 2 recommendation

Phase 1.5 is ready for code review after the recorded checks, with the existing API response contract preserved. No tested regression was found in the reviewed Phase 1 offline cases. Runtime rollout and unattended expiry are **not ready**: Phase 1 is still uncommitted/unintegrated, reliable candidate fairness/retry ownership is missing, stale unlinked-intent replay needs an explicit age guard, and reconciliation must not be reported as definitive expiry. Browser fallback and payment-screen reload limitations are documented above.

Proceed to Phase 2 only after review accepts this integration and assigns those backend/operational fixes with the database team. Phase 2 can begin with offline work on the age guard, durable/fair scheduling and payment resumption; enabling hosted checkout or the expiry scheduler requires its own approved deployment and database/provider validation. Stop at this Phase 1.5 review boundary.
