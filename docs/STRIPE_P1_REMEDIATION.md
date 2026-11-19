# Stripe Safety Phase 1 ? P1 remediation and combined Phase 3 acceptance

Verdict: **GO for another independent offline security review.** Publication and activation remain gated by independent review and separate owner authorization. This branch is intentionally **Test-Mode-only and NOT production Live Mode ready**. Both PAYMENT_SAFETY_ENABLED and PAYMENT_MONITOR_ENABLED remain false in example/default configuration. No real credentials, provider calls, hosted database activity, commits, pushes, merges, deployments or PR changes occurred.

## Source and integration identity

- Branch/worktree name: feature/stripe-safety-p1-integration / voxbazaar-stripe-safety-p1-integration.
- HEAD/base: 60bd7231614c9616ce1abbd07a11f9ab19ee83fb, parent cdcbd0057fec59f9148e3ff96c0c5cd6d78daecf.
- Reviewed Stripe Phase 1 files were read from the original uncommitted worktree, verified against its reviewed evidence hashes, and transplanted into this separate worktree. The original was not rebased, reset, cleaned, staged or edited.
- Seventeen reviewed runtime/test files were incorporated. The shared runner was reconciled intentionally: retain Phase 3 API-port/media configuration and exact 26-browser requirement; append the Stripe PostgreSQL step and require 8 original + 4 new P1 scenarios.
- No original Phase 3 browser test, test server or evidence file changed. Inherited evidence remains byte-identical, rather than being regenerated or relabeled as new evidence.
- Final pre-execution snapshot: 1615d81e46d22628294533eae7b9a19939bd70194876ee8a651f42abef3d25e2, containing 421 source inputs. All current runtime inputs match it; integrity passed after testing. This report, evidence summary and copied source manifest are post-execution metadata, explicitly excluded from the tested source claim.

## P1 root cause and minimal production fix

Previously, requirePaymentSafety checked activation, required strings and key mode, while the complete bundle check ran only inside stripe(). Checkout could therefore commit an order/stock hold before transport rejected local configuration. Refund reservation or transfer claiming could likewise precede the local failure, which existing conservative provider-error handling correctly treated as unresolved.

requirePaymentSafety now invokes the complete assertStripeTestConfig before returning. Invalid local configuration returns fixed 503 STRIPE_TEST_CONFIGURATION_REQUIRED before the financial mutation boundary. Existing callers cover checkout creation/resume/expiry, webhook receipts, Stripe fulfillment/refund reservation, and transfer enqueue/process/recovery. Refund reserve may acquire validation locks first, but writes no pending marker before the boundary.

Direct refund reconcile also invokes requirePaymentSafety before its provider-error catch can create a review hold. This protects pre-existing pending refunds, in addition to new refund attempts. The actual transport retains its complete check as defense in depth.

No provider uncertainty was reclassified. Timeouts, connection loss, malformed provider responses and unknown outcomes retain their conservative pending/reconciliation handling. The new regression confirms a valid local bundle with an unconfirmed refund response still creates the required hold. No global uncertain=false shortcut, speculative stock release or blind financial retry was introduced.

## Real PostgreSQL zero-mutation proof

The mandatory gate used fresh loopback PostgreSQL 17.11, real migrations 0001-0007 via vb_migrator and restricted vb_app for actual API/service operations. No fixture-only replacement schema, new migration or runtime grants were introduced.

Each invalid configuration case exercised actual checkout POST, admin refund POST and seller completion PATCH, plus real SQL-backed transfer processing and direct pending-refund reconciliation. API calls returned 503 with the preflight error; service calls rejected at that boundary. Tests compared complete rows before and after across orders, product stock/variants, vendor orders, refunds, transfer operations including leases/attempts, audit records, webhook receipts and payout accounts.

| Invalid local configuration | New orders / stock changes | New pending refunds / review holds | Transfer operation changes | Provider requests |
| --- | --- | --- | --- | --- |
| Wrong bundle digest | 0 / 0 | 0 / 0 | 0 | 0 |
| Missing publishable key | 0 / 0 | 0 / 0 | 0 | 0 |
| Mismatched configured account | 0 / 0 | 0 / 0 | 0 | 0 |
| Changed webhook signing secret | 0 / 0 | 0 / 0 | 0 | 0 |

The before/after SHA-256 is identical in all four cases; exact hashes and counters are in the evidence JSON. Existing pending transfer/refund fixtures remained unchanged. The gate separately retains all eight prior Stripe PostgreSQL cases, including valid card-only creation, same-key contention, lost-response retry, legacy v1 replay/processing, signed-event validation, duplicate success and stale legacy no-recreation.

The credential digest still establishes only local bundle integrity. It cannot prove that opaque keys/signing secrets belong to the named Stripe account. No offline result is presented as provider identity verification.

## Combined acceptance results

| Mandatory check | Actual result |
| --- | --- |
| Phase 3 real Chrome/browser scenarios | 26 PASS, 0 FAIL/SKIP |
| Real API/adapter/workflows | 34 PASS, 0 SKIP |
| Existing security/concurrency checks | 28 PASS, 0 SKIP |
| Stripe PostgreSQL scenarios | 12 PASS: 8 original + 4 P1 |
| Isolated Stripe safety child | 58 PASS: all 49 existing + 9 P1; exact count and no skips enforced |
| Backend offline suite | 642 outer PASS, 0 FAIL, 22 files |
| Existing checkout / durable-payment / payment-config children | 67 / 88 / 47 PASS |
| M3 / shop-status children | 39 / 46 PASS |
| Frontend unit/contract suite | 74 PASS, 0 FAIL/SKIP |
| API, web, shared TypeScript | PASS |
| Production build | PASS |
| Missing-prerequisite negative control | Expected failure verified |

Child and outer Bun test counts are nested, not additive unique-test totals. No mandatory scenario silently skipped. Browser API requests were forwarded to the real local server; fault injection only aborted or held requests. Stripe responses were entirely in-process fixtures; native provider fetch was never delegated. The actual API server remained in local no-charge mode for the browser/workflow gate; the Stripe SQL child used isolated in-memory synthetic configuration while environment activation flags stayed false.

The final PostgreSQL log contained zero deadlocks and zero unexpected errors. Ten intentional security-probe errors are retained: one negative-stock constraint rejection, two denied updates and seven duplicate-review uniqueness rejections. These are expected adversarial assertions, not concealed database failures. Both parent API and Stripe fixture API recorded zero unexpected API errors, external attempts and real provider calls. Disposable clusters/web/API processes stopped and ephemeral synthetic account files were removed.

## Legacy, payment semantics and retained safeguards

New orders retain the reviewed card-v2 profile, pinned API version and v2 key. Existing unmarked attempts retain the original v1 body/key and narrow legacy version-header exception. No legacy row was upgraded, key rotated, financial request changed or existing ambiguous provider attempt declared failed. Recovery beyond the original window remains on hold without replacement creation.

Refund/transfer outcome classification, frozen allocation amounts, stock protections, webhook signature/receipt handling and M3 business rules remain in place. The only additional production behavior relative to reviewed Stripe Phase 1 is complete preflight at the existing safety boundary and direct refund reconciliation. Other extra changes adapt synthetic test fixtures to that stricter boundary; their auto-bound fixture helpers are test-only, while the P1 tests deliberately use static broken bindings.

The original optional isolated PostgreSQL fixture was updated to supply complete synthetic configuration as well; it was typechecked but its separate native enrollment command was not executed. The mandatory real-migration vb_app gate above was executed.

## Reproducible verification

From this worktree, use installed Node, pnpm 10.12.1, Bun, Chrome and the repository-pinned PostgreSQL 17.11-5 binaries. No credentials or application .env files are required:

    $env:MVP_CLEAN_DEPENDENCIES='1'
    node scripts/validate-mvp-workflows.mjs (Get-Command bun).Source
    # Change to the frozen source directory printed by the gate:
    node scripts/validate-checkout-offline.mjs (Get-Command bun).Source

Dependencies were installed with the frozen lockfile in a new snapshot-owned node_modules/store, lifecycle scripts disabled. Dependency installation may use the package registry; application testing does not contact providers or hosted databases. No other worktree dependencies were used.

Final gate artifacts are under tmp/mvp-snapshots/1615d81e46d22628294533eae7b9a19939bd70194876ee8a651f42abef3d25e2/source/tmp/mvp-native-950c3bb1-f143-4ef9-a5a8-4738c446f439. Offline logs are in that source's tmp/validation-1794320912285. Exact hashes, source identity and concise results are in STRIPE_P1_REMEDIATION_EVIDENCE.json. The complete pre-execution manifest is evidence/STRIPE_P1_COMBINED_SOURCE.json. The combined runtime diff is tmp/STRIPE_P1_COMBINED.patch; its hash is recorded in the evidence.

An initial combined run passed the 26 browser, 34 API, 28 security and eight original Stripe SQL cases, then failed P1 fixture setup because two synthetic orders reused one PaymentIntent identifier. The real unique index correctly rejected it. Fixture IDs were made distinct; no constraint was disabled. That failed immutable snapshot/log is retained and is not acceptance. The final snapshot above passes all checks. The focused shop-status child prints an expected injected fixture diagnostic; it passed and is not an unexplained real database error.

## Exact changed files relative to Phase 3 base

1. apps/api/.env.example ? reviewed blank Test Mode settings; activation flags stay false.
2. apps/api/package.json ? retain all existing suites and include Stripe safety wrapper.
3. apps/api/src/lib/checkout-safety.ts ? reviewed versioned intent policy and private field exclusion.
4. apps/api/src/lib/env.ts ? reviewed backend-only bundle settings.
5. apps/api/src/lib/payment-policy.ts ? reviewed test-only key restriction plus P1 complete pre-mutation verification.
6. apps/api/src/lib/refunds.ts ? preflight direct pending-refund reconciliation.
7. apps/api/src/lib/services.ts ? reviewed transport guard and API-version/legacy exception.
8. apps/api/src/lib/stripe-payment-profile.ts ? reviewed card/legacy request profiles.
9. apps/api/src/lib/stripe-test-config.ts ? reviewed bundle verifier and pinned API version.
10. apps/api/src/lib/stripe-webhooks.ts ? reviewed new-profile method policy.
11. apps/api/src/routes/orders.ts ? reviewed profile stamping for new Stripe orders only.
12. apps/api/test/checkout-safety.cases.ts ? reviewed regressions plus complete synthetic preflight bundle.
13. apps/api/test/durable-payments.cases.ts ? reviewed valid synthetic transport configuration.
14. apps/api/test/payment-monitor.cases.ts ? complete synthetic bundle for unchanged M3 scenarios.
15. apps/api/test/payment-safety.cases.ts ? complete synthetic bundle and valid signing-secret fixtures.
16. apps/api/test/postgres-isolated.integration.ts ? complete bundle in existing optional SQL fixture.
17. apps/api/test/shop-status.cases.ts ? complete bundle retained across fixture resets.
18. apps/api/test/stripe-safety-postgres.ts ? eight retained scenarios plus four P1 zero-mutation cases.
19. apps/api/test/stripe-test-safety.cases.ts ? 49 retained cases plus nine P1 regressions.
20. apps/api/test/stripe-test-safety.test.ts ? exact 58-pass/no-skip child enforcement.
21. scripts/mvp-real-backend-runner.mjs ? preserve 26 Phase 3 browser cases; require 8+4 Stripe SQL cases.
22. docs/STRIPE_P1_REMEDIATION.md ? this publication-safe report.
23. docs/STRIPE_P1_REMEDIATION_EVIDENCE.json ? sanitized results, file/log hashes and provenance.
24. docs/evidence/STRIPE_P1_COMBINED_SOURCE.json ? full frozen source manifest.

## Preservation and publication privacy

Before/after comparison verified all 25 pre-existing worktrees: HEAD, Git status, file sets and all 8560 captured non-secret source files stayed unchanged. Original Stripe uncommitted work is intact. Phase 3 evidence and browser implementation retain their original hashes. No existing PR was accessed for mutation.

New publication documents use repository-relative artifact paths and contain no local Windows usernames or absolute private paths. Raw logs, dependency-resolution records and private preservation snapshots remain ignored local artifacts; only their hashes/relative references appear in the publication summary. Historical evidence inherited from Phase 3 is intentionally not edited or redacted in place, preserving its reviewed identity and original paths. The original Stripe report/evidence with machine-specific paths was not copied into this candidate.

## Remaining findings and activation gates

P1 local preflight mutation finding is closed by the production boundary and real SQL/HTTP proof above, subject to independent verification. No unspecified reviewer finding ID is claimed closed.

Remaining activation blockers:

- Stripe sandbox/account ownership and actual key/signing-secret pairing need separately authorized verification; the local digest is not provider proof.
- Connect account creation still needs durable retry/concurrency and ambiguous-response recovery.
- Platform vs connected-account webhook topology, API versions and signing-secret custody remain unresolved.
- Legacy automatic/deferred methods must be reviewed/segregated before M3 activation; do not rewrite unresolved legacy requests.
- Hosted database identity, post-migration acceptance, restricted grants, RLS/TLS and backend activation remain database-team gates.
- Recovery scheduling, heartbeats, alert routing, staffed reconciliation ownership and authorized hold resolution are not provisioned.

Remaining P2/P3 scope limits: recovery jobs' structured reconciliation results need operational monitoring rather than relying only on exit zero; post-transfer refunds/reversals, out-of-band refunds/disputes and actual bank-payout reconciliation remain incomplete; native payment recovery and broader browser/device coverage remain separate. None is newly enabled by this patch. The branch is not suitable for production Live Mode, and no provider activation or publication approval is inferred from local test success.

