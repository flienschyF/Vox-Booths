# MVP Phase 1 — mandatory real-backend acceptance gate

Date: 2026-11-10, Asia/Irkutsk. **GO for independent review of the offline gate; no hosted/payment activation is authorized.**

Branch: `feature/mvp-integration-readiness`.
Worktree: `C:/PROJECT VBAZAAR/voxbazaar-mvp-integration`.
Reviewed baseline and current HEAD: `31b316d526f01654b16798fdeff7137b5082e87b` (M3 PR #55, descended from PR #54 head `3d58a2ec1973e21980158bd4f0e3e59c1287db65`). All implementation changes remain uncommitted here. Other worktrees and PRs are preserved.

## What runs

The supervisor verifies reviewed ancestry, rejects environment files, strips ambient application credentials, verifies every installed PG17 binary against the reviewed release hashes, and initializes a NEW cluster on an ephemeral 127.0.0.1 port. Fixture setup verifies the native data_directory and port before any DDL. Nothing accepts an existing DATABASE_URL, listener or application database.

The fixture is test-owned DDL and synthetic records only; no migration, seed/reset tool, migration history or Supabase connection is used. The cluster's default postgres database is disposable because the ENTIRE cluster is new and verified. The real API runs as non-superuser/non-bypass-RLS vb_app, with fixture-scoped grants. A separate read-only mvp_observer checks the committed database state. Loopback trust authentication and inexpensive synthetic bcrypt hashes are fixture conveniences, never production configuration.

The actual production route handlers run in a separate real Bun HTTP server. The actual `apps/web/src/api/http.js` and client/token adapter send real requests to it; no route interception, mock browser API or mocked service/module is used in the acceptance path. Server-side fetch is denied universally, client fetch permits only this server's exact origin, and redirects fail closed. Payment/email/storage provider keys are absent. Explicit local test mode creates provider:none orders with no charge; M3 and payment-safety activation remain disabled. Test-only checkout request limits are raised to accommodate concurrency checks; production defaults are unchanged.

The existing Node real-backend suite then runs against the same server. Its request helper now forwards explicit Idempotency-Key headers, and three-maker creation verifies recovery using the same key. `VB_MVP_ACCEPTANCE_REQUIRED=1` converts missing configuration, missing write authorization, insufficient fixtures and payment-disabled skips into failures. The supervisor also refuses nonzero skipped counts and verifies a negative missing-configuration run fails before connecting.

## Proven assertions

1. Actual frontend authentication and catalog contracts return three distinct synthetic makers.
2. Three-maker quotes have consistent server-calculated totals.
3. Twelve concurrent same-key frontend requests return one order and one access capability; SQL shows one parent and three vendor orders.
4. Independent SQL inspection shows every selected product decremented exactly once; payout component arithmetic is consistent.
5. Same key with changed checkout content returns IDEMPOTENCY_KEY_REUSED without another order or stock change.
6. Discarding the successful last-item result leaves stock zero; quote now reports unavailable, yet recovery-only POST returns its committed order. SQL binds the recovered order to the unique last-item allocation.
7. Missing/wrong recovery keys and changed guest email fail without creating another order.
8. Another authenticated buyer cannot recover the original buyer's checkout or read private orders.
9. Missing/wrong guest order access keys fail. Correct capability succeeds; GET does not echo access keys or internal payment metadata.
10. Payment-resume rejects missing/wrong ownership and returns the same no-charge order for a valid capability, without provider access.
11. Restoring the original frontend token state still recovers the original order, with no additional allocation.

Raw negative HTTP responses are checked in addition to frontend exceptions: error-only envelopes may not expose the known order ID, access key or buyer email. The tests therefore do not rely on the frontend adapter hiding leaked response data.

The separate existing real-backend suite covers refresh-token races, buyer privacy, cross-shop product writes, suspended sellers, staff roles, concurrent product saves and three-maker quote/order contracts. All ten cases execute with zero skips.

## Final verification

| Check | Result |
| --- | --- |
| New real frontend-adapter / API / PostgreSQL acceptance | 11 checks PASS, 0 skipped |
| Existing real-backend Node suite | 10 tests PASS, 0 skipped |
| Missing-prerequisite negative probe | Expected nonzero exit verified |
| Complete backend offline suite | 637 outer tests PASS, 0 fail, 20 files |
| Frontend unit/contract | 74 PASS, 0 fail, 0 skipped |
| API/web/shared TypeScript | All three exit 0 |
| API external attempts / internal errors | 0 / 0 |
| API and disposable PostgreSQL shutdown | Verified exit 0; no postmaster.pid remains |

Backend child wrappers are not additive unique tests. Initial development found that synthetic products with no photo were rejected by the unchanged seller API (422); fixtures were corrected to valid loopback image URLs, which these HTTP-only tests never retrieve. The first gate failed correctly; its logs remain available and are not passing evidence.

Final gate evidence: `tmp/mvp-native-dbf08411-537e-4706-af83-2b8544595656/`.
Offline/TypeScript evidence: `tmp/validation-1794279564882/`.
Source, log and patch hashes plus exact file manifest: `MVP_PHASE1_REAL_BACKEND_EVIDENCE.json`.

## Reproduction

Requirements: Windows, Git, Node 22+ (verified with 24.21.0), installed Bun (verified with 1.4.4), existing monorepo dependencies, and the pinned PostgreSQL 17.11-5 tool profile installed under the current user's `AppData/Local/VoxBazaar/tools`. No downloads or dependency installation occur in these scripts. This worktree reuses installed dependencies through ignored junctions; package sources resolve to this worktree's shared package.

From the integration worktree:

```powershell
node scripts/validate-mvp-real-backend.mjs (Get-Command bun.exe).Source
node scripts/validate-checkout-offline.mjs (Get-Command bun.exe).Source
git diff --check
```

The first is the MANDATORY gate. It exits 0 only for complete acceptance, zero skipped critical tests and verified cleanup; otherwise it exits 1 with a fixed failure stage and retained logs. Do not use the legacy optional test command without the supervisor as evidence of gate success. A missing binary/configuration/fixture is a failure. Synthetic account credentials are generated outside the repository, passed privately and removed on cleanup; evidence contains no passwords, access tokens or order access keys.

On a forced OS/process kill, inspect the exact recorded run/PID/data directory before manually stopping only that owned cluster. Ordinary success/failure paths shut down their server and cluster. There is no generic stop/reset/delete of existing PostgreSQL services.

## Exact source changes

- apps/api/package.json — retain existing offline suites and add gate-policy tests.
- apps/api/test/helpers/mvp-schema.sql — explicit test-owned fixture schema and scoped grants.
- apps/api/test/mvp-fixture.ts — verified empty-cluster fixture and synthetic account creation.
- apps/api/test/mvp-server.ts — real API server, local identity/role checks, outbound deny and controlled shutdown.
- apps/api/test/mvp-acceptance.ts — actual frontend adapter over HTTP plus independent SQL assertions.
- apps/api/test/mvp-gate-policy.test.ts — eight unsafe-target/cluster boundary checks.
- apps/web/tests/integration/real-backend.test.mjs — explicit headers, mandatory prerequisite mode and same-key recovery assertion.
- scripts/mvp-gate-policy.mjs — reviewed baseline and target/path guards.
- scripts/validate-mvp-real-backend.mjs — fresh-cluster/server supervisor and evidence collection.
- docs/MVP_PHASE1_REAL_BACKEND_GATE.md — this report and commands.
- docs/MVP_PHASE1_REAL_BACKEND_EVIDENCE.json — final hashes, results, provenance and boundaries.

## Limits and next gate

This proves the PostgreSQL-backed local NO-CHARGE order workflow and frontend HTTP contracts, not a real Stripe reservation/charge. Stock is allocated exactly once for local orders; no card is authorized, captured or confirmed. Lost-response recovery is tested by discarding a committed application result, not by forcing a TCP disconnect or rendering a browser retry screen.

The schema fixture covers the exercised API contract and selected FK/amount constraints. It does NOT install or certify migrations 0001–0007, normalized-order-item/status/financial triggers, hosted grants/RLS/TLS, schema history or migration readiness. No hosted state was verified. Full-schema verification remains a separate approved database-team activity.

No Next.js/browser rendering, cookie/proxy integration, real email/media delivery, Stripe/Shippo test-mode operation, shipping wiring or payout activation is proved here. Those remain subsequent reviewed milestones. Core API/frontend/shared production source, PR #54/#55, main, UI, M3 and shipping worktrees were not modified. No commit, push, merge or deployment occurred. Stop for independent review.
