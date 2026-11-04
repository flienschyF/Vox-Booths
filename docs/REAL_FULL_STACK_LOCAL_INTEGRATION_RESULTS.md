# VoxBazaar v3 - Real Full-Stack Local Integration Results

Date: 2026-11-04. Integration checkpoint: abc1344ec747ded75da9e5b9e5bf22a336dded82 on integration/ui-backend-security.
Backend checkpoint: c507087d10738ec1d851e041f942cbbcb8945680 on fix/backend-security-p0.

## Outcome

Real PostgreSQL, the integrated Bun API and the production Next frontend were tested locally. The corrected existing frontend integration suite passed all 10 write-enabled tests. Nine actual Chrome/browser/proxy checks passed. No Stripe or Supabase operation occurred.

| Run | Passed | Failed | Skipped / cancelled |
| --- | --- | --- | --- |
| Initial configured frontend run, before test-runner correction | 0 | 0 | 3 skipped, 7 cancelled; CLI exit 1 |
| Corrected non-destructive frontend mode | 5 | 0 | 5 intentionally skipped, 0 cancelled |
| Corrected write-enabled frontend mode | 10 | 0 | 0 |
| Configuration/host/write guard probes (isolated evaluation) | 8 | 0 | 0 |
| Actual browser/proxy smoke assertions, final attempt | 9 | 0 | 0 |

The production frontend build passed with the compiled API proxy pointing at the real local API. Earlier backend offline/13-case database results were not rerun or relabeled as new results in this phase.

## Disposable PostgreSQL environment

- Existing native PostgreSQL 16.15 binaries: C:/Program Files/PostgreSQL/16/bin.
- Fresh private data directory: C:\Users\PONGOA~1\AppData\Local\Temp\voxbazaar-pg16-native-cae87601e9f6103bd1efce8aa6779ccb\cluster.
- Native system identifier: 7704143883613871040.
- Exclusive listener: [::1]:55432; PostgreSQL process PID during the run: 39320.
- Dedicated database: vb_disposable_cae87601e9f6; schema: voxbazaar.
- Fresh random synthetic admin/operator/runtime/migration passwords and JWT secret were kept only in the protected temporary directory outside Git. Directory ACLs were restricted to the current user and SYSTEM.
- Previous disposable clusters/data were preserved; no existing database was reset or reseeded.
- Existing Windows PostgreSQL PID 33932 on 0.0.0.0:5432 and [::]:5432 was never connected to, stopped, restarted, reconfigured or modified.

The integration branch's existing enrollment, independent data marker/hash, canonical-path checks, native cluster metadata, expected executable/-D directory, PID/listener ownership and SQL role/database/address/start-time checks were required before database operations. Identity was rechecked before enabling write tests and during final verification/shutdown. No guard was bypassed.

## Bootstrap, migrations, seed and permissions

The existing bootstrap succeeded as a fresh non-superuser operator. Guarded migrations 0001-0004 applied, and a rerun verified checksums with no pending migrations. Runtime TEMP/schema CREATE/owner membership were all false. Migration receipts remained unchanged at the end.

The guarded seed actually produced 13 accounts, 8 shops and 30 products. It includes Buyer A/B, Seller A/B, spare sellers, Moderator, Support and Super Admin. A real query verified suitable simple, published, positive-stock products from all 8 shops, exceeding the three-shop prerequisite. The seed credentials file stayed outside Git.

The seed does not pre-suspend a seller. Write-mode integration temporarily suspended the spare seller through the authorized admin route, tested restrictions, then reinstated it. Final SQL confirmed status approved.

The PostgreSQL automatic creator edge remained ADMIN=true, INHERIT=false, SET=false, with grantor vb_native_admin. **This is not accepted as VoxBazaar's Supabase/bootstrap security policy.** It was retained as a documented local-test risk only; no managed privilege was altered or unsupported revocation attempted.

## Real API startup and basic smoke

The API ran from the integration worktree at http://127.0.0.1:4000, PID 33452. A temporary private launcher imported the unchanged real API handle and explicitly set Bun.serve hostname=127.0.0.1; the committed entrypoint was not changed. This avoided its default unspecified bind address.

Runtime used only vb_app, DATABASE_SCHEMA=voxbazaar, NODE_ENV=test, a fresh JWT secret, HttpOnly refresh cookies with SameSite=Lax and Path=/api/auth, and Secure=false only for local HTTP. MIGRATION_DATABASE_URL was absent from the API process.

Health executed a real database query and returned 200. Catalog returned 30 products. Cookie-based login, bearer me, refresh, logout and refusal of the revoked refresh cookie passed (200/200/401 for refresh/logout/reuse). Buyer access to seller products and admin stats returned 403.

Stripe/webhook, email-provider and S3 credentials were empty. The API launcher blocked outgoing HTTP and recorded zero attempts across 161 handled requests. Local no-charge order mode was enabled only after disposable identity verification.

## Existing frontend integration suite - real direct HTTP

The unchanged scenarios ran through apps/web test:integration against the live loopback API, not a mock fixture. A test-only skip-option correction was necessary, described below. Direct HTTP request tracing retained method, pathname, safe input fields, status and error codes; passwords, Authorization/Cookie values and response tokens were not logged. Client tracing rejected non-target HTTP origins.

Non-destructive mode passed 5 tests. Its 5 skips were expected: Buyer B initially had no order, and cross-seller writes, temporary suspension, concurrent saves and order creation required explicit business-write approval. Login and refresh still wrote session data, as intended.

Before setting VB_INTEGRATION_ALLOW_WRITES=1, native and SQL identity were reverified; there were zero orders before this stage. The write-enabled run passed all 10 tests:

- Refresh concurrency: simultaneous use of one token yielded one 200 and one 401.
- Buyer A received 403 for Buyer B's private order; anonymous access was denied and Buyer A's list excluded it.
- Seller A received 404 for Seller B's product reads/edits; the foreign product remained present and unchanged after the delete attempt.
- Suspended spare seller could read its shop/products but received 403 SHOP_NOT_ACTIVE for restricted order/payout/shipping/listing operations. It was restored afterward.
- Super Admin, Moderator and Support matched the existing endpoint permission matrix. Buyers/sellers were denied admin stats, anonymous access returned 401, and moderator stats withheld recent buyer orders.
- Concurrent saves from one updatedAt produced 200/409 PRODUCT_CHANGED; missing updatedAt returned 422.
- Three-shop quote arithmetic and parent/vendor order structure passed.

Final database state contained 2 synthetic parent orders: Buyer B's one-shop order and a guest order with 3 distinct vendor shops. The three-shop total was 11448 cents, equal to the sum of vendor subtotals, shipping and tax. Stock was never negative.

The explicit local fixture mode records provider=none and status=paid; this is its no-charge test convention, not a Stripe success. There were zero Stripe webhook receipts and zero seller transfer operations. No card payment was confirmed and no real payment/transfer was initiated.

## Actual browser and same-origin proxy verification

After the direct HTTP scenarios passed, the frontend was built with API_URL=http://127.0.0.1:4000, NEXT_PUBLIC_API_URL empty and Stripe's public key empty. No database/migration/JWT secrets were supplied to the frontend build or process.

The production frontend ran only at http://127.0.0.1:3100, PID 26824. Its compiled rewrite manifest was checked before launch. Installed Chrome 156.0.8078.79 and the already installed playwright-core package drove real pages against Next and the real API/PostgreSQL.

Nine final assertions passed:

1. Real database health through Next's /api proxy.
2. Anonymous protected-page redirect to same-origin login, preserving next=/studio/products.
3. Seller login, HttpOnly/Lax/path cookie attributes and a real protected product list.
4. Reload restored the session via the proxy and rotated the real refresh cookie.
5. Real catalog rendered product links.
6. Browser logout cleared the cookie; revisiting the protected page redirected to login.
7. Buyer login reached /account and rendered the actual empty-order view.
8. Super Admin login reached /admin with a successful real stats request.
9. All 28 browser API responses used the frontend origin, with no page JavaScript errors.

External font/image requests were deliberately blocked (fonts.googleapis.com and lh3.googleusercontent.com); this verifies local functional behavior, not external asset delivery or a visual-design acceptance gate. Browser profiles/screenshots stayed in the protected temporary area. No fixture API was started.

This browser/proxy evidence is separate from the direct Node integration suite. It does not claim exhaustive browser coverage of every seller editor or admin screen.

## Actual issue and temporary harness corrections

The first configured run exposed a Node 24.21.0 test-runner compatibility bug: configProblem() returned null on valid configuration and that value was supplied as describe's skip option. A retained minimal reproduction showed that skip:null skips the parent and cancels asynchronous child tests, while skip:false executes them. The first run made no API requests.

The only application-repository code change is in apps/web/tests/integration/real-backend.test.mjs: normalize the successful value with configProblem() || false, with an explanatory comment. Production/Supabase URL rejection, explicit write opt-in, loopback checks and scenario assertions remain unchanged. Eight isolated probes verified those boundaries. No frontend contract/snapshot or production application code was changed.

Two early private browser-harness attempts also failed: one asserted before the protected-data request completed; another assumed a main element in the legacy buyer view, which renders a div. Actual source inspection and explicit response/view waits corrected those harness assumptions. Their results are retained alongside the final passing run. No application behavior failure was observed in the completed scenarios.

## Cleanup and evidence

The temporary web/API processes were stopped only after verifying their expected executable, unique launcher/script, PID and exclusive loopback listener. The enrolled PostgreSQL cluster was then reverified and stopped using its own pg_ctl data directory.

Ports 3100, 4000 and 55432 are no longer listening. Both original port-5432 listeners still belong to PID 33932. No Windows service or OS setting was changed.

Sanitized API/web/build/integration logs, safe request traces, final SQL summaries, guard probes, browser results/screenshots and shutdown evidence are retained under the private temporary root above. Raw API/web logs were replaced by sanitized versions; generated credentials/enrollment/data remain private outside Git and are not report payloads.

## Files and remaining approval boundaries

Integration HEAD remains abc1344ec747ded75da9e5b9e5bf22a336dded82. Changes awaiting review:

- Modified apps/web/tests/integration/real-backend.test.mjs (test-only false/null normalization).
- New docs/REAL_FULL_STACK_LOCAL_INTEGRATION_RESULTS.md (this report).

Original frontend/backend branches and the R1 proposal remain untouched. No merge, commit, push or deployment occurred in this phase.

Local full-stack checks passed within the scope above. Before Supabase: separately approve access/initialization, resolve the outstanding bootstrap ADMIN policy, verify managed-role/default ACL and PUBLIC TEMP compatibility, private-schema exposure, hosted TLS and Session Pooler behavior. The full Stripe Connect/refund/transfer/tax/dispute lifecycle remains unverified. This local no-charge run does not establish production financial readiness.

Stop for review before committing these two files or starting any Supabase phase.
