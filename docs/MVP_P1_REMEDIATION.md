# MVP P1 security and concurrency remediation

2026-11-10, Asia/Irkutsk. **GO for independent re-review of the offline remediation. Hosted/backend/payment activation remains BLOCKED pending its separate approvals and verification.**

Worktree: `C:\PROJECT VBAZAAR\voxbazaar-mvp-integration`; branch `feature/mvp-integration-readiness`; unchanged HEAD/base `31b316d526f01654b16798fdeff7137b5082e87b`. No commits, pushes, merges, PR changes or deployment. The review path supplied with `INDEPENDENT_REVIEW\.md` was resolved to the existing `INDEPENDENT_REVIEW.md`.

## Root causes and changes

**P1-A: FK lock upgrade deadlock.** Checkout previously inserted vendor orders first. Migration 0006's AFTER INSERT trigger derives normalized order items whose product foreign keys acquire KEY SHARE locks. Competing transactions then attempted FOR UPDATE in `adjustStock`, forming an incompatible lock-upgrade cycle. Sorting each vendor's items alone did not prevent that cycle or give a global order across vendors.

Checkout now calls the existing, globally sorting `adjustStock` once on all quoted cart lines **before** inserting any vendor order. Every product is locked and stock adjusted in the same original checkout transaction, before normalized-item FK locks exist. Any later validation/trigger error still rolls back stock and orders together. Idempotency advisory locking/replay remains before allocation; recovery-only checkout, buyer scoping, payment resume, provider calls and response shapes remain unchanged. No broad deadlock catch or automatic payment retry was added.

**P1-B: archive cleared staff removal.** Seller DELETE bypassed the PUT removal guard: ordered products were unconditionally changed from removed to draft, then PUT could publish them. DELETE now locks the tenant-owned product, checks removed status, checks order history and performs archive/delete plus audit in one transaction. Staff moderation and seller archival serialize on that row. Removed products return existing `REMOVED` 409; missing/cross-shop products return 404. Legitimate ordered products still return `{deleted:false,archived:true}`, with an updated version; unsold products still return `{deleted:true}`. Staff restoration uses the existing published operation; no unsupported admin draft/restore API was introduced.

## Conditions and P2 closure

| Condition | Implementation and proof | Status |
| --- | --- | --- |
| G1 | Mandatory fixture loads pinned roles and all seven checksum-verified migrations through the actual driver and direct `vb_migrator`; runtime keeps exact column/table grants and triggers. Only a test identity SELECT grant and read-only observer are added. Synthetic parent/vendor seed inserts share a transaction for deferred totals. | CLOSED offline |
| G2 | Mandatory synchronized 16-buyer/different-key last-unit race, plus reversed multi-product/multi-vendor carts. Each requires one 201, fifteen error-only 409s, one normalized allocation per product, stock zero, no winner ID/email/access-key leakage and no API errors. Existing twelve same-key requests, changed intent, last-item recovery and scope tests remain mandatory. | CLOSED offline |
| G3 | Public gate captures baseline plus all source bytes before execution into a read-only, content-addressed snapshot. It verifies complete file inventory/hashes before and after execution; the inner runner refuses a missing/invalid snapshot. Four offline tests check valid input, digest tampering, rehashed wrong bytes and omitted source. Phase 1/2 historical overlays are separately frozen against the baseline. | CLOSED for source/evidence capture |
| Cookie Origin/CSRF | Cookie-mode refresh/logout require exact request origin, configured WEB_URL origin or configured CORS origin. Missing, opaque `null` and untrusted origins fail before session mutation or Set-Cookie, including logout without an incoming cookie. Explicit native refresh-token bodies retain their existing authority/rotation contract. Chrome verifies legitimate cookie/proxy behavior; real HTTP probes verify denial, no session consumption, valid logout and native rotation. | FIXED |
| Malformed encoding | Route matching and cookie parsing now execute inside the API error boundary; URIError returns sanitized JSON 400 `BAD_ENCODING`. Both malformed-cookie and route probes require 400. | FIXED |
| Reply size | Replies enforce the same 2,000-character maximum as initial messages. The direct oversized-reply probe now requires 422. | FIXED |

The former handwritten `apps/api/test/helpers/mvp-schema.sql` is preserved as a historical Phase 1 file and is **not executed by the mandatory gate**. No migration, bootstrap role definition or hosted privilege policy was edited.

## Exact remediation manifest (relative to preserved Phase 2)

| File | Purpose |
| --- | --- |
| `apps/api/src/routes/orders.ts` | Global stock adjustment before FK-trigger inserts; reply length validation. |
| `apps/api/src/routes/seller.ts` | Transactional tenant/moderation-safe delete/archive, audit and version update. |
| `apps/api/src/index.ts` | Controlled decoding/parsing error boundary. |
| `apps/api/src/lib/http.ts` | Cookie Origin guard. |
| `apps/api/src/routes/auth.ts` | Guard cookie session refresh/logout, preserve explicit native token handling. |
| `apps/api/test/mvp-fixture.ts` | Replace handwritten DDL with real migration/role bootstrap and production grants. |
| `apps/api/test/mvp-security-acceptance.ts` | Twenty-seven mandatory SQL/real-HTTP security and concurrency checkpoints. |
| `apps/api/test/mvp-snapshot.test.ts` | Four actual-repository snapshot guard regressions, without mutating source. |
| `apps/api/package.json` | Add snapshot tests; retain every existing offline suite. |
| `scripts/mvp-snapshot.mjs` | Capture and verify complete content-addressed read-only source. |
| `scripts/mvp-real-backend-runner.mjs` | Snapshot-required native PG/API/browser supervisor; exact 11/10/13/8/27 counts; real migration metadata. |
| `scripts/validate-mvp-real-backend.mjs` | Public snapshot entry point; mandatory full Phase 2 gate for either supported invocation. |
| `scripts/mvp-browser-workflows.mjs` | Use supervisor-allocated loopback web origin, configured as trusted before API startup. |
| `docs/MVP_P1_REMEDIATION.md` | This report. |
| `docs/MVP_P1_REMEDIATION_EVIDENCE.json` | Hash manifest, test evidence, historical snapshots and immutable review-packet reference. |

All twenty pre-existing uncommitted files were archived under ignored `tmp/p1-remediation-before/` before editing. Four earlier harness/package files are extended above; existing Phase 2 UI fixes and Phase 1/2 reports/evidence remain byte-identical. Main, PR #54/#55, UI redesign, M3 and shipping implementation workspaces remain untouched.

## Actual verification and diagnostics

Final source snapshot: `d79097f800b08f2bf6649eea2326553c7e91d2c87e4e8228ef0011d5b962eaac`.

Final gate: `tmp/mvp-snapshots/<digest>/source/tmp/mvp-native-f6d04a99-d72e-40c8-a08d-5688c17e44ac/`.
Offline checks: `tmp/mvp-snapshots/<digest>/source/tmp/validation-1794285496305/`.

| Check | Actual result |
| --- | --- |
| Existing checkout adapter/API/PostgreSQL | 11 passed, zero failed/skipped |
| Existing real API integration | 10 passed, zero failed/skipped |
| Buyer/seller/admin adapter workflows | 13 passed, zero failed/skipped |
| Mandatory security/concurrency | 27 passed, zero failed/skipped |
| Chrome, production Next, real API | 8 passed; zero fake responses, page errors or provider attempts |
| Production web build | PASS |
| Full backend offline | 641 passed, zero failed; 21 files, including four snapshot tests |
| Frontend unit/contract | 74 passed, zero failed/skipped |
| API/web/shared TypeScript | All PASS |
| Missing critical prerequisites | Expected child failure verified |
| Final API errors/provider attempts | 0 / 0 |
| Final PostgreSQL deadlock diagnostics | Zero deadlock errors |
| Snapshot source integrity | Complete inventory and bytes unchanged after tests |
| Cleanup | API, web and own PG cluster stopped; synthetic account file removed |

The negative control is separate from acceptance. It copies the frozen gate into another disposable environment, restores only baseline `orders.ts` and `seller.ts`, and retains the exact new synchronized P1 assertions. Browser testing is explicitly omitted in this diagnostic control; the full final gate above includes all eight browser tests. Result: **expected FAIL verified**, both P1 regressions fail; PostgreSQL recorded **28 deadlocks** across the two cart races. The pre-remediation independent reviewer copy also reproduced the full archive/republish bypass (DELETE 200, publish 200, public GET 200). Prior reviewed diagnostics show the product FOR UPDATE cycle and a two-session SQLSTATE 40P01 upgrade reproduction. Paths and hashes are retained in the evidence JSON. No production key or payment is involved.

An initial fixed-code gate correctly failed one test that requested unsupported admin status draft; corrected to the existing published restoration contract, without relaxing the P1 race or removal assertions. All 27 cases then passed. Negative-control setup also encountered copied read-only file attributes and native Windows path length limits; those setup failures are retained and not counted as tests passing. The successful control uses a short disposable path.

Historical source identities, using baseline plus a complete read-only phase overlay:

- Phase 1 (11 files): `940a7c4e7fbfdc0c5ddbae5c804fd6d2c4c8024f0d1851f19d232d01f40da5cb`.
- Phase 2 (20 files): `1629265889151e8511c632f7a8688183f9c0bdaceec9c506ab68ef416b7abd49`.

Manifests and files live under `tmp/mvp-phase-archives/<digest>/`; combine them with a fresh checkout of the exact baseline to reconstruct those phases. They preserve prior evidence rather than rewriting historical results. The current snapshot captures all source files, not just changed-file hashes at the end of a mutable run. Reports/evidence generated after tests are explicitly identified as metadata; final code/test files must match the tested snapshot. A hash-addressed, read-only review packet freezes the report, patch and selected evidence/logs as well.

## Reproduce

From this worktree, with the already installed toolchain:

```powershell
node scripts/validate-mvp-workflows.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'
# Equivalent mandatory full gate:
node scripts/validate-mvp-real-backend.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'
```

The command writes the source manifest before execution and prints its digest/path with final PASS/FAIL evidence. Run offline/TypeScript checks from that exact printed snapshot source directory:

```powershell
node scripts/validate-checkout-offline.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'
```

Requirements: Windows, Git, Node 24, Bun 1.4.4, installed Chrome/playwright-core and existing dependencies, and hash-pinned PostgreSQL 17.11-5 tools. There are no downloads. The supervisor accepts only fresh loopback clusters, strips ambient application environment, rejects app env files and verifies PG binaries before starting. Build/synthetic account artifacts are separate from source. Run sequentially for a given snapshot because Next build outputs are mutable artifacts. Keep the worktree/artifact path short enough for native Windows PG tools.

## Remaining limits

- GO means ready for independent re-review, not permission to merge or activate. Hosted post-migration identity/grants/TLS verification, deployment configuration and Stripe test-mode approval are still separate blockers.
- Real-migration tests are local PostgreSQL 17.11 with no-charge fixtures. No actual payment, refund, transfer, Shippo, hosted database or storage/email provider acceptance is claimed. M3/payment protections remain unchanged and covered by existing offline suites; they are not provider-activated by this gate.
- Browser tests still cover buyer/session/retry and admin-read flows; comprehensive seller/admin write-form coverage remains a subsequent MVP acceptance task. HTTP-adapter and adversarial direct API tests do not replace that coverage.
- Read-only source snapshots are guarded against accidental mutation, not an OS administrator deliberately defeating file attributes and the verifier. Installed dependencies are reused; source lockfiles and tool versions are recorded, but node_modules bytes are not independently frozen. Retain the immutable packet with its externally recorded digest.
- Sixteen contenders and opposite cart order are mandatory proofs at this tested load, not an unlimited-capacity/performance guarantee. Unrelated database failures remain outside this specific lock-cycle fix; the gate fails on any unexpected API error.
- Forced process/OS termination may bypass normal cleanup. Inspect the recorded owned PID/data directory before recovery; never stop a generic PostgreSQL service or use an existing/hosted database.

Stop after offline verification for independent re-review. No authorization for hosted writes or provider testing is inferred.
