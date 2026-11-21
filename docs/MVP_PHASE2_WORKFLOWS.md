# MVP Phase 2: real-backend workflow acceptance

Decision: **GO for independent review of this offline implementation. Hosted activation and payment activation remain BLOCKED.** No commit, push, merge, PR change or deployment was performed.

## Reviewed source and preservation

- Worktree: `C:\PROJECT VBAZAAR\voxbazaar-mvp-integration`
- Branch: `feature/mvp-integration-readiness`
- HEAD/base: `31b316d526f01654b16798fdeff7137b5082e87b`
- Phase 1's eleven source/evidence files were archived byte-for-byte under ignored `tmp/phase1-preserved/` before editing. Its report and evidence remain unchanged. Three Phase 1 harness files are extended below; its 11 acceptance checks and 10 existing integration tests pass again.
- No production backend, checkout, payment, stock, shared-contract, migration or shipping-provider source changed. Existing flat-rate shipping, manual tracking and pickup remain authoritative.

## Exact Phase 2 manifest

| File | Change |
| --- | --- |
| `apps/api/test/helpers/mvp-schema.sql` | Give the test-owned shops fixture the shipping default already present in migration 0001; seller application initially exposed this fixture omission. No migration was executed. |
| `apps/api/test/mvp-fixture.ts` | Phase-2-only synthetic reconciliation order for admin presentation. No PaymentIntent, external request or charge. |
| `apps/api/test/mvp-workflows.ts` | Thirteen mandatory actual frontend HTTP-adapter/API/PostgreSQL workflow checkpoints. |
| `scripts/validate-mvp-real-backend.mjs` | Optional Phase 2 stages, bounded browser build/test time, retain original failing stage during cleanup. Original Phase 1 invocation remains supported. |
| `scripts/validate-mvp-workflows.mjs` | Reproducible Phase 2 entry point. |
| `scripts/mvp-node-network-guard.mjs` | Allow only explicit loopback API/web origins in Next build/server HTTP and fetch. |
| `scripts/mvp-browser-workflows.mjs` | Production build and eight Chrome checks using the real API. Network faults abort selected requests; successful responses are never mocked. Target app error panels rather than Next route announcements; handle Windows preload URLs and signal-based process exit. |
| `apps/web/src/views/Account.jsx` | Saved items and buyer/seller threads retain visible loading/error/retry states instead of disappearing or reporting empty results on failure. |
| `apps/web/src/views/Shop.tsx` | Maker search and local shop/product requests expose independent errors and retry; genuine empty results retain existing wording. |
| `apps/web/src/admin/Orders.tsx` | Interpret payment through existing shared `checkoutState`; reconciliation takes priority over failed/paid labels, and confirmed expiry is explicit. API response contract unchanged. |
| `docs/MVP_PHASE2_WORKFLOWS.md` | This manifest, commands, coverage and limitations. |
| `docs/MVP_PHASE2_WORKFLOW_EVIDENCE.json` | Machine-readable hashes, test results, preservation and review patch reference; excludes its own hash. |

Inherited Phase 1 files not listed above are unchanged, including its package-script update and required-mode/idempotency changes to `apps/web/tests/integration/real-backend.test.mjs`.

## Reproduce

From this worktree, using the installed Bun path:

```powershell
node scripts/validate-mvp-workflows.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'
node scripts/validate-checkout-offline.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'
```

Requirements: Windows, Git, Node 24, Bun, installed dependencies, installed Chrome and `playwright-core`, and the hash-pinned PostgreSQL 17.11 tools described in the Phase 1 gate. No downloads occur. The supervisor rejects ambient application env files, unexpected HEAD, nonlocal targets and pre-existing cluster data. It creates synthetic accounts in a temporary file, a fresh loopback-only cluster and real API under `vb_app`; PostgreSQL binaries are hash checked before execution. Next is production-built against that run's fresh API. Chrome blocks external requests and service workers. No provider credentials are supplied. Run sequentially in this worktree to avoid `.next` build collisions.

The gate exits nonzero on any failed child, missing prerequisite, failed workflow, browser failure or cleanup failure. Required-mode missing configuration is explicitly tested to fail. Results and logs are retained under ignored `tmp/mvp-native-<run>/`; account credentials are removed on cleanup. Do not publish raw synthetic authentication files or cluster data.

## Actual results

Successful real gate: `tmp/mvp-native-7f80d167-0cca-4573-8b9d-31b1d5b31bc4/`.
Successful offline checks: `tmp/validation-1794281433258/`.

| Check | Result |
| --- | --- |
| Phase 1 checkout adapter/API/PostgreSQL acceptance | 11 passed, 0 failed/skipped |
| Existing real-backend integration | 10 passed, 0 failed/skipped |
| New buyer/seller/admin HTTP-adapter workflows | 13 passed, 0 failed/skipped |
| Chrome against production Next and actual API | 8 passed, 0 failed/skipped; 0 mocked responses, 0 page errors |
| Production web build | PASS |
| Complete backend offline suite | 637 passed, 0 failed; 20 files |
| Frontend unit/contract suite | 74 passed, 0 failed/skipped |
| API/web/shared TypeScript | All PASS |
| Missing required prerequisite | Expected failure verified |
| Provider attempts / API errors | 0 / 0 |
| Cleanup | API, web and PostgreSQL stopped; synthetic account file removed |

API checkpoints cover registration/login, pending seller application, booth update and verification submission, private draft creation, admin approval, publication/edit and stale-version rejection, moderation and permission denial, server-calculated flat shipping, tracking-required shipping transitions, buyer history and verified reviews, pickup transitions, tenant-scoped messaging, admin orders/audit. The original gate continues to prove same-key concurrency, one inventory allocation, changed-intent conflict, final-item lost-response recovery and recovery privacy.

Browser checks cover cookie restoration and order history; inbox, makers, local and saved-item failures/retries; admin payment-review priority and order-list retries; and genuine empty maker results. Local faults only abort requests; recovery reads PostgreSQL-backed API responses. Early runs are retained as diagnostic evidence: one fixture-default failure, one Windows preload failure, then UI failures and selector ambiguity with Next's route announcer. The final selectors target `.vb-message[role=alert]`; final evidence is the successful run above.

## Outstanding limits and dependencies

- This uses a test-owned PostgreSQL schema, not migrations 0001–0007. It proves current API/adapter behavior under a restricted application role, not hosted grants/RLS, migration readiness or production schema equivalence.
- No real Stripe, Supabase or Shippo calls. Payments remain no-charge local fixtures. Hosted post-migration verification, backend activation, Stripe test-mode authorization and provider-specific payment/transfer reconciliation remain separate gates.
- Seller/admin write workflows are exercised through the actual frontend HTTP adapter; this is not complete browser form coverage of seller application, product editing, refunds or every admin screen. Refund/payment provider behavior is covered only by existing offline mocks.
- Upload/storage/email, real carrier delivery, full shipping schema, operational schedulers, mobile/accessibility and UI-redesign integration are not activated or fully accepted by this phase. Shippo remains separately reviewed and unwired.
- The missing-response checkout test discards a committed response rather than injecting a TCP disconnect. Browser error cases abort local requests rather than simulate every proxy/timeout failure.
- Local fixture auth uses loopback trust inside the disposable cluster. Do not reuse its configuration or synthetic identities in hosted environments.

Review the machine-readable evidence and combined patch before integration. Stop here for independent review; this report grants no activation approval.
