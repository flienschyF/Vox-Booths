# MVP final hardening and local PR preparation

2026-11-10, Asia/Irkutsk. **GO for a local MVP integration commit and PR preparation. Stop before push or PR creation.** This is not hosted, Stripe or Shippo activation approval.

Target: `feature/mvp-integration-readiness` at `C:\PROJECT VBAZAAR\voxbazaar-mvp-integration`. Parent baseline: `31b316d526f01654b16798fdeff7137b5082e87b` (PR #55). The reviewed fingerprint `d79097f800b08f2bf6649eea2326553c7e91d2c87e4e8228ef0011d5b962eaac` was independently rehashed against all 406 inputs before changes; all 31 existing changes were archived under `tmp/final-hardening-before/`.

## R1 closure

The old parser searched for application/json anywhere in Content-Type. A simple cross-origin `text/plain;application/json` request therefore entered the native body-token path, which skipped Origin validation and unconditionally cleared the browser cookie.

The parser now compares the exact, case-insensitive media type before parameters. Cookie-session endpoints reject unsupported media types with JSON 415. Cookie logout requires the existing trusted-Origin check. Explicit body-token logout checks Origin when present, revokes only that supplied token, and **never emits Set-Cookie**, including when an unrelated browser cookie accompanies the native request. Legitimate cookie logout still clears the cookie; legitimate native logout remains supported.

Direct API regressions exercise six misleading media types, untrusted/opaque origins with real JSON, unchanged sessions after denial, a native token alongside an unrelated cookie, and legitimate cookie logout. The ninth real-browser test serves a local attacker document on an untrusted origin, verifies that its request actually carries the existing HttpOnly session cookie, sends `text/plain;application/json`, requires 415/no Set-Cookie, verifies unchanged cookie bytes and a successful authenticated refresh, then verifies legitimate logout clears the cookie. The server and all API responses are real; no API response is mocked.

## Verification

Final tested source snapshot: `31d53c33d27a7801bd0f34fb6cf8db97c7369fe6dd351094b5bdf40531a0a4fd`.

All new raw logs and dependency records are inside this worktree:
`tmp/mvp-snapshots/<digest>/source/tmp/mvp-native-a1f44c84-8a3c-4cf4-b9fd-4eea066d8318/` and `source/tmp/validation-1794289163376/` beneath that snapshot.

| Check | Result |
| --- | --- |
| Real API/frontend adapter and workflow checks | 34 passed, zero failed/skipped |
| Restricted-role security/concurrency checks | 28 passed, zero failed/skipped |
| Production Next + Chrome + actual API | 9 passed, zero failed/skipped; zero mocked responses/page errors |
| Full backend offline | 641 passed, zero failed; 21 files |
| Frontend unit/contract | 74 passed, zero failed/skipped |
| API/web/shared TypeScript | All PASS |
| Production build | PASS |
| PG17 migrations 0001–0007 and exact runtime grants | PASS, disposable local cluster only |
| Same-key retries and synchronized 16-way competing carts | PASS; one allocation per product; controlled loser responses |
| Provider attempts / API errors / deadlocks | 0 / 0 / 0 |
| Missing prerequisites and frozen source identity | Fail-closed checks PASS |
| Cleanup | Owned PostgreSQL/API/web stopped; synthetic account file removed |

A staged whitespace check triggered a fresh snapshot. One replay then exposed an existing order-history assertion ahead of its asynchronous data load; it now waits for a visible real order link. That failed replay is retained under snapshot e879952ba44f03dc7a2c51ae5bf0cf78d09daa9addf10c0ff56ebc8caf837e73 and is not counted as acceptance.

The first R1 clean run passed 34/28/8 before adding the browser regression. The expanded install initially hit a Windows package-copy error; the retained log is a setup failure, not a test pass. Its retry used only that new snapshot's own isolated package store. The final gate and offline results above use the completed clean install.

## Review conditions

| Condition | Status |
| --- | --- |
| O1 immutable commit | The local commit is created only after validating the complete staged diff and matching every staged code/test input to the successful snapshot. `tmp/mvp-local-commit.json` records the resulting commit/tree, complete committed manifest and digest; commit identity cannot be embedded in itself. |
| O2 clean dependencies | PASS. pnpm 10.12.1, frozen lockfile, fresh snapshot-owned node_modules/store, package import by copy, lifecycle scripts disabled. Next/React/Playwright/TypeScript and shared workspace resolution remain inside that snapshot; no dependency resolution enters another worktree. Lockfile SHA-256: `e65207dca24ae0df8b5f9fd2ebbf7ec201c673b6da587e0b88fd823ecc359d5a`. Existing worktree dependency links were preserved but not used by acceptance. |
| O3 evidence location | New evidence/logs, source manifest, installation records and review packet are inside the MVP worktree. The compact results and tested-source manifest are committed beside this report. Historical external artifacts are explicitly listed below. |
| O4 browser write forms | OPEN, disclosed in the PR draft. Seller application/verification/booth/product forms, seller shipping/pickup/reply forms, and admin approval/moderation write forms still need complete real-browser acceptance. Their API/adapter flows are covered; nine browser checks do not certify all forms. |

The isolated clean mode is explicit so existing offline workflows can still reuse preinstalled dependencies. PR-readiness evidence must use clean mode:

```powershell
$env:MVP_CLEAN_DEPENDENCIES='1'
node scripts/validate-mvp-workflows.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'
# Run from the exact printed snapshot source directory:
node scripts/validate-checkout-offline.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'
```

Tool prerequisites remain Windows, Node 24, installed pnpm 10.12.1, Bun 1.4.4, Chrome and hash-pinned PG17.11-5 binaries. Clean installation may contact the npm registry; application/provider execution remains loopback-only. No dependency installation scripts run. Native Windows path limits and forced-process cleanup limitations from the earlier reports still apply.

## Manifest and historical evidence

Only six existing implementation/test harness files changed relative to the last P1 review: `apps/api/src/index.ts`, `apps/api/src/routes/auth.ts`, `apps/api/test/mvp-security-acceptance.ts`, `scripts/mvp-browser-workflows.mjs`, `scripts/mvp-real-backend-runner.mjs`, and `scripts/mvp-snapshot.mjs`. Four final report/evidence files are added. The entire stacked MVP change manifest, including inherited Phase 1/2/P1 files, is recorded in `MVP_FINAL_READINESS_EVIDENCE.json`; `evidence/MVP_FINAL_SOURCE.json` is the complete pre-execution source manifest. Reports produced after tests are identified as metadata, not silently included in the tested fingerprint.

Historical external artifacts are not prerequisites for the new gate and are not claimed as checked-in files:

- `C:\PROJECT VBAZAAR\voxbazaar\tmp\mvp-independent-review-20261110\INDEPENDENT_REVIEW.md` and `review-evidence.json`: earlier independent findings and diagnostics.
- `C:\PROJECT VBAZAAR\voxbazaar\tmp\nc\result.json` and its recorded run directory: prior old-code negative control (28 deadlocks; expected failure).
- Claude's earlier review scratchpad at `C:\Users\PONGOA~1\AppData\Local\Temp\claude\28fe0ad6c72d5da9\d77d9966-c4a4-4c7c-a646-acdff2dc8333\scratchpad\mvp-iso`: historical independent reviewer helpers.
- PG/Bun/Chrome/pnpm binaries installed outside Git are toolchain prerequisites, not hidden source or other-worktree dependencies.

Earlier reports/evidence are retained unchanged as historical phase records, including their old paths and dependency limitations. This report supersedes those limitations only for the final clean validation. No Supabase readiness or provider testing is inferred from old plans or new local tests.

## Stacked PR preparation

Read-only GitHub metadata confirmed #54 OPEN at `3d58a2ec1973e21980158bd4f0e3e59c1287db65`, based on main; #55 OPEN at `31b316d526f01654b16798fdeff7137b5082e87b`, based on `feature/unified-checkout-integration`.

Required order: **#54 → #55 → MVP**. Proposed MVP base: `feature/m3-payment-monitoring`; proposed head: `feature/mvp-integration-readiness`. The draft title/body are in `MVP_INTEGRATION_PR_DRAFT.md`. No push or PR operation is performed by this phase.

Remaining blockers: owner authorization before push/PR creation; upstream stacked reviews/integration; O4 write-form acceptance; separate hosted post-migration/backend activation verification; separate Stripe test-mode authorization; separate Shippo/shipping review. Flat-rate/manual shipping remains the current workflow. No hosted services, migrations, real payments or provider calls were activated.
