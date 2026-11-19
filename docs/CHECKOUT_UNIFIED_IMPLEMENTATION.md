# Unified hardened checkout implementation

Prepared 2026-11-09 (Asia/Irkutsk) for review. **All three reproduced integration failures are resolved in the isolated candidate. GO for code review; BLOCKED for executing Stripe test-mode scenarios until the separately owned environment prerequisites below are met.** Stripe remains disabled. No merge, commit, push, PR, deployment, hosted connection or migration occurred.

## Source and integration strategy

Worktree: `C:/PROJECT VBAZAAR/voxbazaar/tmp/checkout-unified`, detached at verified hardened main `de52f03605f92d9d5edd7b09cb2e4ab2e2af1ab4`. The 46 reviewed Phase 1.6 overlay files were copied by explicit Git-visible file list, with SHA256 provenance, onto that base. This is the consolidated Phase 1/1.5/1.6 implementation; obsolete UI backend/migration/CI files were not reapplied. The UI's secureRandom helper and seven tests were reconciled with the newer controller/cart. No branch merge was performed. Existing uncommitted work in all three source trees is preserved: **1002 original file hashes and all three HEADs verified unchanged**. The isolated worktree is uncommitted; merging its detached HEAD would carry no implementation.

Base payment services, database configuration/client, migration driver, refunds, transfers, Home view and hero asset match hardened main byte-for-byte. The consolidated webhook additions preserve verification, metadata/amount/currency/mode checks, duplicate receipts and late-payment reconciliation; durable/refund/security regressions pass. No styles, layouts or unrelated views/assets were changed. Historical phase reports are retained for provenance; this report supersedes their unresolved secureRandom and sold-out recovery limitations.

## Fixes and behavior changes

1. **F1, secure randomness:** cart lifecycle IDs use localId, including HTTP LAN fallbacks. Financial idempotency uses secureRandomUUID and an early secure-context/digest/randomUUID guard before storage or POST. Resume, Stripe.js loading and confirmation also check secure context. Existing single-flight promises, cross-tab Web Locks, shared-storage read-back, generation handling and uncertain-outcome retry persistence remain intact. SECURE_CONTEXT_REQUIRED is declared client-only. The seven original secure-random regressions and the LAN-capability browser regression pass.
2. **F2, last-stock lost-response recovery:** an unavailable-items quote now keeps the checkout form accessible in recovery-only mode, hides misleading partial totals and offers bag review. Re-entering identical details selects the original durable key. Pickup-only recovery includes an explicit original address-mode choice, preserving pre-existing fingerprint shapes without persisting contact information. POST /api/orders?recover=1 uses the same scoped key, fingerprint and advisory transaction lock, replaying before quote evaluation. Missing key is 400 CHECKOUT_RECOVERY_KEY_REQUIRED; no scoped match is 409 CHECKOUT_RECOVERY_NOT_FOUND; content mismatch remains IDEMPOTENCY_KEY_REUSED. The no-match branch stops before new order/payment/stock creation. Success keeps the existing response contract. Normal new orders still validate stock. Concurrent route tests prohibit re-quoting during replay; shipping and pickup browser cases verify unchanged body/key across refresh.
3. **F3, expiry fairness:** both SQL and memory selection exclude refundReconciliationRequired as well as reconciliationRequired. Review rows therefore cannot occupy every batch-one evaluation and be skipped forever. Existing durable claims, backoff, stale-claim recovery and reconciliation-first claim checks remain. Restarted batch-one regression and actual local SQL/concurrent-worker checks verify eligible inventory is released once while review rows remain held.

## Verification evidence

| Check | Actual final result |
| --- | --- |
| Backend offline | 624 outer pass, 0 fail; isolated child suites 42 / 47 / 88 / **66** / 46 pass |
| Frontend unit + contract | **74 pass, 0 fail, 0 skipped**, including secureRandom, recovery and auth-refresh forwarding |
| Production browser | **15 pass, 0 fail, 0 skipped**, including LAN guard, last-stock shipping/pickup recovery, reloads, processing and reconciliation |
| TypeScript | API, web and shared pass |
| Production Next build | Pass, synthetic publishable key and loopback-only API; never deploy this artifact |
| PostgreSQL 16.15 | Three focused checks pass: actual SQL predicate, actual FOR UPDATE serialization, concurrent expiry/restart with one cancellation/release/audit |
| Diff/preservation | git diff --check passes; original source hashes unchanged; no application migration-file diff |

Outer backend totals include wrappers and must not be summed with child counts as unique cases. Exact log paths and hashes are in CHECKOUT_UNIFIED_EVIDENCE.json. Offline rerun: node scripts/validate-checkout-offline.mjs <installed-bun> --browser. Local PostgreSQL rerun: node scripts/validate-checkout-postgres.mjs <installed-bun>. The latter explicitly initializes a NEW loopback-only cluster, verifies its actual data_directory, uses minimal fixture tables and a provider mock, and stops its own cluster. No repository migration, seed or reset script runs. It does not prove hosted permissions, full-schema integration, PG17 behavior or production performance.

## Reproducing the verification

Run every check from a **Git checkout or worktree** of the integration branch (not a `git archive` export), reached by its normal long path:

1. `corepack pnpm install --frozen-lockfile`
2. Unset `DATABASE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `PAYMENT_SAFETY_ENABLED` in the shell. Nothing here may reach a real database or Stripe.
3. `node scripts/validate-checkout-offline.mjs <path-to-bun> --browser`

Expected: `"allPassed":true`; backend offline 624 pass / 0 fail across 17 files (the checkout-safety child suite alone is 66); API, web and shared typechecks pass; web unit + contract 74/74; production build 41/41 pages; checkout browser suite 15/15. The full browser set (`VB_OFFLINE_BROWSER=1 node --test --test-concurrency=1 "tests/e2e/*.test.mjs"` in `apps/web`, after that build) is 53/53. `apps/api` `test:offline` alone now runs the same 17 files.

**Limitations outside a Git checkout** (found by the independent review; none is a product defect):

- `apps/api/test/database-preparation.test.ts` ("credential export rejects all Git checkout paths") needs the working directory to be inside a Git checkout. In an export, or anywhere under the system temp directory, that one base test fails (623/624). The validation script runs the browser stage only when every earlier stage passes, so it then skips the browser checks.
- On Windows, a tree reached through an 8.3 short path (for example `C:\Users\ABCDEF~1\...`) can make `next build` stop with `InvariantError: Expected workUnitAsyncStorage to have a store` while prerendering. Use the long path, or build with `corepack pnpm --filter @voxbazaar/web build`.
- `git archive` and a `git apply` run outside a repository follow the global `core.autocrlf`, so files may get CRLF endings. For byte-for-byte provenance checks use `git -c core.autocrlf=false archive …` and `git -c core.autocrlf=false apply …`. The repository itself forces LF (`.gitattributes`).
- For an export, the manual equivalent is: `bun run typecheck` and `bun run test:offline` in `apps/api` (expect only the Git-checkout test above to fail); `corepack pnpm typecheck`, `corepack pnpm test` and `corepack pnpm build` in `apps/web` (for the browser suite, build with `API_URL=http://127.0.0.1:1` and a synthetic `pk_test_` value, never a real key); then the e2e command above with `VB_OFFLINE_BROWSER=1`.

**Post-review integration changes.** These supersede the evidence hashes for the two files concerned. Everything else is byte-identical to the reviewed patch (SHA-256 `a9e260b7f68214c7b9181105844e3612a5367c476e5e987ae732e66bd928853f`).

- `apps/api/package.json`: `test:offline` now includes `./test/checkout-cors.test.ts` (sha256 `aa31d41bd7707863c96114ce387a73fc333832ead8ea0b39f9be9fb5fc929a4e`).
- `scripts/validate-checkout-offline.mjs`: appends the CORS test only when `test:offline` does not already list it, so it runs once (sha256 `4f6412253ada0f9dff1b9b7b58c44e3c4207969f51e32fffe7da17549450a5d9`).
- This section.

Development attempts: sandbox dependency reads and pg_ctl token creation required local execution permission; early attempts were not counted as passing. A temporary JSX edit, a test's relative refresh URL and PostgreSQL fixture schema qualification were corrected before final verification. The earlier successfully started cluster and final successful cluster both have confirmed stop exits; the denied-start sandbox attempt created no listener. Nonfatal module-format/nested-workspace tracing warnings remain.

## Remaining prerequisites and risks

- **Review/integration:** obtain approval of this uncommitted combined diff. Keep the original UI and backend trees intact. After approval, use this hardened-base overlay as the integration source; never merge/copy the older dirty UI backend or reapply Phase 1 over Phase 1.6. Rebuild from an approved dedicated checkout/configuration.
- **Database team:** independently verify hosted schema/migration lineage, runtime grants and dedicated/session-capable locking semantics. Check duplicate checkout hashes before any separately approved unique checkout-key index. Measure expiry plans with BOTH review flags, null/false handling and durable attempt-time ordering; assess a partial unpaid-Stripe candidate index. No new index/schema/migration is supplied or executed here. Local focused SQL tests do not replace these checks.
- **Stripe test-mode setup:** separate authorization, approved test-only account/credentials stored outside the repo, test-only database/runtime, HTTPS secure frontend, exact CORS origins, proxy forwarding of Idempotency-Key and recover query, callback/return URLs and signed-webhook delivery. Keep activation disabled until approved database readiness. Then validate 3DS/redirect reload, provider timeouts/lost responses, signed webhook retries/order races, cancellation/processing, stale unlinked attempts, refunds and transfer recovery using test-mode only. No provider endpoint was called here.
- **Operations:** scheduler, external runtime/overlap limits, bounded database lock/statement timeouts, heartbeat/backlog/retry/reconciliation alerts and an accountable reconciliation owner are still unprovisioned. Start with measured small batches; the existing per-row leases/backoff are correctness controls, not a provisioned scheduler.
- **Browser/recovery limits:** HTTPS/localhost, supported Web Locks and shared localStorage are required for new financial intents. Session backup can replay an existing shared key, not create an independent key. Clearing storage, switching identities/devices or forgetting original details can require support; no PII was persisted to bypass this boundary. Recovery-only never upgrades itself to order creation. Access-key URLs retain the prior bearer-capability/log-redaction requirement. Processing payments depend on signed webhooks. Synthetic test builds must not be deployed.

**Recommendation:** the three code blockers are closed and the unified candidate passes local verification. Stripe test-mode execution is **BLOCKED pending review approval and the separately managed database/secure test environment prerequisites**. Phase 2/rollout remains blocked pending provider and operational evidence. Stop here for review; no Vendor Payout Hold work was started.

## Exact changed files against hardened main

- apps/api/.env.example (reviewed Phase 1.6 overlay)
- apps/api/package.json (reviewed Phase 1.6 overlay)
- apps/api/src/jobs/expire-checkout-reservations.ts (reviewed Phase 1.6 overlay)
- apps/api/src/lib/checkout-expiry-report.ts (reviewed Phase 1.6 overlay)
- apps/api/src/lib/checkout-safety.ts (reviewed Phase 1.6 overlay)
- apps/api/src/lib/env.ts (reviewed Phase 1.6 overlay)
- apps/api/src/lib/http.ts (reviewed Phase 1.6 overlay)
- apps/api/src/lib/payment-store.ts (new/reconciled in this fix pass)
- apps/api/src/lib/rate-limit.ts (reviewed Phase 1.6 overlay)
- apps/api/src/lib/stripe-webhooks.ts (reviewed Phase 1.6 overlay)
- apps/api/src/routes/orders.ts (new/reconciled in this fix pass)
- apps/api/test/checkout-config.test.ts (reviewed Phase 1.6 overlay)
- apps/api/test/checkout-cors.test.ts (reviewed Phase 1.6 overlay)
- apps/api/test/checkout-expiry-report.test.ts (reviewed Phase 1.6 overlay)
- apps/api/test/checkout-postgres.integration.ts (new/reconciled in this fix pass)
- apps/api/test/checkout-safety.cases.ts (new/reconciled in this fix pass)
- apps/api/test/checkout-safety.test.ts (reviewed Phase 1.6 overlay)
- apps/api/test/durable-payments.cases.ts (reviewed Phase 1.6 overlay)
- apps/api/test/helpers/payment-memory-store.ts (new/reconciled in this fix pass)
- apps/api/test/payment-safety.cases.ts (reviewed Phase 1.6 overlay)
- apps/web/src/api/client.js (reviewed Phase 1.6 overlay)
- apps/web/src/api/http.js (new/reconciled in this fix pass)
- apps/web/src/lib/apiErrors.ts (new/reconciled in this fix pass)
- apps/web/src/lib/checkoutStorage.ts (reviewed Phase 1.6 overlay)
- apps/web/src/lib/checkoutSubmission.ts (new/reconciled in this fix pass)
- apps/web/src/lib/secureRandom.ts (new/reconciled in this fix pass)
- apps/web/src/lib/stripe.js (new/reconciled in this fix pass)
- apps/web/src/state/cart.tsx (new/reconciled in this fix pass)
- apps/web/src/views/Checkout.tsx (new/reconciled in this fix pass)
- apps/web/tests/contract/checkout-safety.additive.json (new/reconciled in this fix pass)
- apps/web/tests/contract/contract.test.mjs (reviewed Phase 1.6 overlay)
- apps/web/tests/e2e/buyer.test.mjs (reviewed Phase 1.6 overlay)
- apps/web/tests/e2e/checkout-safety.test.mjs (new/reconciled in this fix pass)
- apps/web/tests/support/browser.mjs (reviewed Phase 1.6 overlay)
- apps/web/tests/support/fixture-api/server.mjs (reviewed Phase 1.6 overlay)
- apps/web/tests/unit/api-client.test.mjs (new/reconciled in this fix pass)
- apps/web/tests/unit/checkout-submission.test.mjs (new/reconciled in this fix pass)
- apps/web/tests/unit/guards.test.mjs (reviewed Phase 1.6 overlay)
- apps/web/tests/unit/secure-random.test.mjs (new/reconciled in this fix pass)
- docs/API_CONTRACT.md (new/reconciled in this fix pass)
- docs/CHECKOUT_UNIFIED_EVIDENCE.json (new/reconciled in this fix pass)
- docs/CHECKOUT_UNIFIED_IMPLEMENTATION.md (new/reconciled in this fix pass)
- docs/PHASE_1_5_CHECKOUT.md (reviewed Phase 1.6 overlay)
- docs/PHASE_1_5_CHECKOUT_EVIDENCE.json (reviewed Phase 1.6 overlay)
- docs/PHASE_1_6_CHECKOUT.md (reviewed Phase 1.6 overlay)
- docs/PHASE_1_6_CHECKOUT_EVIDENCE.json (reviewed Phase 1.6 overlay)
- docs/PHASE_1_6_CHECKOUT_PROVENANCE.json (reviewed Phase 1.6 overlay)
- packages/shared/src/checkout.ts (reviewed Phase 1.6 overlay)
- packages/shared/src/index.ts (reviewed Phase 1.6 overlay)
- scripts/record-checkout-evidence.mjs (reviewed Phase 1.6 overlay)
- scripts/validate-checkout-offline.mjs (reviewed Phase 1.6 overlay)
- scripts/validate-checkout-postgres.mjs (new/reconciled in this fix pass)

Combined tracked + new-file patch: tmp/checkout-unified-combined.patch (includes this report and evidence; excludes caches, dependencies, private-cluster data and temporary provenance snapshots). The Git index is unchanged. The patch is checked against the hardened base using an isolated temporary index.
