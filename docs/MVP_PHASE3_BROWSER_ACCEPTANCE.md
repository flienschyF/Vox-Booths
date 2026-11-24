# MVP Phase 3: Seller and Admin browser acceptance

Decision: **GO for independent review of this local test-only patch.** This is not merge, deployment or provider activation approval.

Branch: feature/mvp-browser-acceptance. Worktree: C:\PROJECT VBAZAAR\voxbazaar-mvp-browser-acceptance. HEAD/base: cdcbd0057fec59f9148e3ff96c0c5cd6d78daecf (unchanged; no new commit). Approved committed-source digest independently recomputed: 85b8cac78218513c472d117686af5d72a36fcad9eee71243c24a45a32ea040c6. PR #57 and its worktree were not modified. Dependency order remains #54 -> #55 -> #57; no GitHub writes were performed.

The successful pre-execution, read-only source snapshot is 311317e5526d0f9c175ae424b7418c64356342774c4ca44cbbc5fc72958a9406. docs/evidence/MVP_PHASE3_SOURCE.json records every tested source input. Its four changed executable/test files match the current worktree byte-for-byte. This report, the evidence summary and copied source manifest are post-execution metadata and are explicitly not represented as tested runtime inputs.

## Coverage matrix

All rows below passed using installed Chrome, the production Next frontend, its actual HTTP adapter/proxy, actual API handlers and disposable PostgreSQL 17.11.

| Workflow | Mandatory assertions |
| --- | --- |
| Seller registration/application | Policy error; account and pending booth created through /sell; pending booth not public |
| Verification | Legal/contact/address/consent UI submits; Submitted survives reload; admin approval shows Verified |
| Booth | Edit input retained after real network abort; retry saves; save buttons disabled while real request held; reload persists tagline |
| Products | Real 422 field validation; actual multipart local PNG upload and retrieval; UI publish; dollar-to-cent edit and reload |
| Archive/restore | Real synthetic purchase first; seller Delete action returns archived=true; public 404; legitimate UI republish returns public 200 |
| Moderation | Required reason; aborted write exposes error; retry removes; seller publish radios disabled; UI save and direct archive denied 409; only admin restores |
| Seller approval/rejection | Both admin dialogs write actual status; rejection needs reason; seller sees persisted Not approved/reason |
| Manual fulfillment | Missing tracking returns 422; USPS/tracking saved; shipped then delivered; buyer API sees same tracking; reload preserves state |
| Pickup | Seller enables existing local-pickup setting through shipping form; new pickup order costs zero shipping; ready then picked-up UI transitions |
| Messaging | 2001-character reply returns 422; valid retry writes; reply visible after reload and in buyer API thread |
| Roles | Support browser sees read-only seller panel; no Suspend control; direct support review and seller admin-order access denied 403 |
| Loading/retries | Seller list shows loading while actual request held; never misleading empty state; actual rows render after release; inherited admin-order retry retained |
| Admin orders/payment | Actual order detail and list show Needs payment review, without Payment failed or Checkout expired for uncertain payment |
| Inherited buyer/R1 checks | Original nine real-browser checks remain mandatory, including cross-origin logout cookie security |

Seventeen new browser scenarios plus nine inherited scenarios: **26 PASS, 0 FAIL, 0 SKIP**. The parent gate requires exactly 26, and the browser runner independently checks 9 + PHASE3_CHECKS. Missing prerequisites, failed scenarios or incomplete counts fail the gate. No route.fulfill or fake API response is used. Fault injection only aborts a request or holds it before forwarding to the real server.

Synthetic order/message setup uses actual API calls and explicit Idempotency-Key headers; fulfillment, moderation, verification, shipping, product and message writes under test use UI controls. Existing admin browser session and setup tokens are reused to stay within the unchanged production login rate limit. Cookies/access tokens and response bodies are excluded from the sanitized HTTP ledger.

## Actual verification results

- Real API/adapter/workflows: 11 + 10 + 13 = **34 PASS**, zero skips.
- Security/concurrency: **28 PASS**, zero skips; includes same-key/different-key stock races, tenant/role boundaries, exact database ACLs, moderation bypass and R1 probes.
- Chrome browser: **26 PASS**, zero skips, zero captured page errors or provider attempts.
- Backend offline: **641 PASS**, zero failures, 21 files.
- Frontend unit/contract: **74 PASS**, zero failures/skips.
- API, web and shared TypeScript: PASS.
- Production build: PASS (web-build.log from the real-browser gate).
- Negative missing-prerequisite control: expected failure verified.
- API errors/external attempts: zero. API, web and cluster stopped; ephemeral synthetic account file removed.

Test server role is vb_app, not superuser/BYPASSRLS. The existing gate bootstraps pinned roles and applies the real migrations 0001-0007 via vb_migrator exclusively in a newly-created loopback cluster. Migration receipts, triggers and exact restricted grants are checked by the unchanged security suite; the local identity-table SELECT grant is the only test observer addition. PG17.11-5 binaries are hash checked. No hosted executor, Supabase connection or provider request is used.

Every snapshot installed frozen-lockfile dependencies into its own node_modules/store, with lifecycle scripts disabled. The successful install used pnpm 10.12.1; 690 packages downloaded, 766 added. No other worktree's node_modules is used. See clean-dependencies.json and dependency-resolution.json in the snapshot folder.

## Reproduce

Run from the new worktree in PowerShell; prerequisites are installed Node 24, pnpm 10.12.1, Bun, Google Chrome at the harness path and pinned local PostgreSQL 17.11-5 binaries. Refuse .env files other than .env.example. Dependency installation may access the npm registry; application execution remains loopback-only.

    $env:MVP_CLEAN_DEPENDENCIES='1'
    node scripts/validate-mvp-workflows.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'
    # Use the exact snapshot source path printed by that command:
    Set-Location '<printed snapshot source>'
    node scripts/validate-checkout-offline.mjs 'C:/Users/PONGO AMD/.bun/bin/bun.exe'

Successful run evidence is inside tmp/mvp-snapshots/311317e5526d0f9c175ae424b7418c64356342774c4ca44cbbc5fc72958a9406/source/tmp/mvp-native-448d188d-717d-47a9-b15f-9852066f2a1f. Offline evidence is in that source's tmp/validation-1794311909596. MVP_PHASE3_BROWSER_EVIDENCE.json binds result/log hashes and the full failed-run history to the reviewed source.

## Defects and patch manifest

No production frontend defect was independently reproduced. No production behavior was changed. Failed development runs are retained, not counted as acceptance: ambiguous State/alert/status selectors, wrong test HTTP verb, missing historical order for archive, redundant setup logins hitting the unchanged rate limit, pickup not yet enabled, and an exact message-text selector that omitted its nested timestamp. These were test setup/assertion defects, corrected without weakening backend policies.

Exact changed files relative to approved HEAD:

1. apps/api/test/mvp-server.ts ? use runner-selected loopback API port.
2. scripts/mvp-real-backend-runner.mjs ? reserve API port, supply matching PUBLIC_API_URL for actual local media retrieval, require 26 browser passes.
3. scripts/mvp-browser-workflows.mjs ? run new cases, enforce mandatory count, persist progress and sanitized method/path/status HTTP evidence.
4. scripts/mvp-seller-admin-browser.mjs ? seventeen new real-browser scenarios, UI writes, persistence/authorization probes, failure screenshots.
5. docs/MVP_PHASE3_BROWSER_ACCEPTANCE.md ? this report/coverage matrix and reproducible commands.
6. docs/MVP_PHASE3_BROWSER_EVIDENCE.json ? result summaries, artifact hashes and failed-run history.
7. docs/evidence/MVP_PHASE3_SOURCE.json ? complete frozen pre-execution source manifest.

No payment, checkout, M3, migration or shared-contract production files changed. Existing frontend design is unchanged. No commits, pushes, PR changes, merges or deployment were performed.

## Remaining coverage and activation gates

The targeted desktop Chrome seller/admin write-form gap is closed for the matrix above. This does not certify every dashboard action: mobile layouts, other browsers, keyboard/accessibility flows, bulk media/video, seller review replies, account/staff/category/settings/report write forms, cancellation/refund/payout UI and concurrent multi-tab form edits remain outside this patch. Existing API/contract/security tests continue to cover their recorded boundaries; no broader browser coverage is implied.

Independent review and owner approval are required before integrating this test patch. Keep the stacked PR sequence and all separate hosted post-migration/backend activation, Stripe test-mode/payment/refund/transfer and Shippo/shipping approval gates. Flat-rate/manual shipping remains in use. This local PASS does not authorize external providers or deployment.

