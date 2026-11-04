# VoxBazaar v3 - Windows-native PostgreSQL 16 integration

Date: 2026-11-04. Backend base: c1c36faf05437d451e15737f9d5fb4872c8434c6 on fix/backend-security-p0.
Integration worktree remains integration/ui-backend-security at 4d4b425c91334eae1f08613a301da763b4180313, unchanged.

## Outcome

Current checkpoint after the minimal media fix: the focused real media case passed first, and the complete PostgreSQL suite passed **13/13 with zero failures or skips**. The 50 new media regressions and final 463 substantive offline cases passed; TypeScript passed. See the final media-verification section below. The initial 12-pass/1-fail result is historical and retained for traceability.

### Initial Windows-native checkpoint (before media correction)

The port-only guard was replaced by positive Windows-native disposable-cluster verification. Existing PostgreSQL 16.15 binaries were used; no software was installed and no Windows service or OS setting was changed.

Fresh bootstrap, migrations 0001-0004, checksum-verified no-op rerun and the approved guarded seed all passed. The existing database suite actually executed 13 named tests: **12 passed, 1 failed, 0 skipped**. Previously disabled Bun discovery counted 14 entries, including an unnamed entry; this was not 14 substantive tests. The failure is the existing Windows media-path bug described below, and was not hidden or changed to a skip.

Final offline regressions passed: **413 substantive cases, 0 failures**, plus 4 successful wrapper checks (417 executions including wrappers). Bun's outer summary is 197 passing checks; the four isolated child summaries are 42, 47, 85 and 46. The new disposable guard contributes 73 modeled cases. TypeScript no-emit compilation passed. Eleven additional live/native security probes passed before shutdown.

The new cluster is STOPPED. Supabase initialization and bootstrap ADMIN policy acceptance remain unapproved. No commit, merge, push or deployment was performed.

## Target and isolation evidence

- Binaries: C:/Program Files/PostgreSQL/16/bin; postgres reports PostgreSQL 16.15.
- Fresh private cluster: C:\Users\PONGOA~1\AppData\Local\Temp\voxbazaar-pg16-native-c25f9d0f07e139d5e325fab96997b5a6\cluster.
- System identifier: 7704130636453132020. PostgreSQL PID during this run: 12028.
- Exclusive listener: [::1]:55432. Database: vb_disposable_c25f9d0f07e1.
- Fresh random admin/operator/runtime/migration passwords and JWT secret were generated and retained only in the protected temporary directory outside Git. The directory ACL was restricted to the current user and SYSTEM before credential creation. No existing/shared credentials were read or used.
- Prior cluster 7703824583479786356 was positively identified as shut down and preserved. A fresh cluster avoided reusing its accounts or mutated fixture data.
- Existing host service PID 33932 remained listening on 0.0.0.0:5432 and [::]:5432 throughout. No connection, stop, restart, role/data change or configuration operation targeted that service.
- Shutdown revalidated the enrollment/process identity, stopped only the new data directory, confirmed no 55432 listener, and confirmed both original 5432 listeners still belonged to PID 33932.
- Protected diagnostic files, credentials and the stopped cluster are retained outside Git. They are not part of this change set.

## Guard changes and execution boundary

All seed/integration operations now require NODE_ENV=test, LOCAL_DISPOSABLE_TEST=true, DATABASE_SCHEMA=voxbazaar, the exact DISPOSABLE_DATABASE_NAME and LOCAL_DATABASE_WRITE_APPROVAL=<action>:<database>. Actions are seed, integration and migration. The selected URL must use the expected vb_app or vb_migrator identity with its enrolled random credential. Migration and runtime secrets are distinct.

The only approved test endpoint is the enrolled literal [::1]:55432. DNS names, IPv4 alternatives, host/public/Supabase URLs, URL options, missing credentials, arbitrary ports and session/transaction pooling are refused. External Stripe/email/storage settings must be empty.

Port/opt-in/environment variables alone cannot authorize SQL:
1. DISPOSABLE_DATABASE_EVIDENCE points to an absolute evidence.json in a private temporary directory named voxbazaar-pg16-native-<random_run>.
2. Independently recorded enrollment includes format/version, run nonce, database, host/port, native cluster system identifier, canonical data directory and SHA-256 digests of newly generated runtime/migrator credentials.
3. A separate marker inside the data directory contains the run/system ID and hash of the enrollment bytes. Both markers must match. Canonical paths must remain under the expected private temp root; evidence/root/data junction escapes and Git checkout locations are rejected.
4. Native pg_controldata must report the recorded system identifier and running state. The installed postgres binary must be version 16; its data-directory configuration must specify only ::1 and port 55432.
5. postmaster.pid must match the data directory, PID, port and start time. Windows process inspection must identify the installed postgres.exe with the matching -D directory. netstat must show exactly one listener for that PID, exclusively [::1]:55432.
6. Only then may a SQL client be constructed. Before writes, a read-only SQL probe checks login/current role, database, address/port, PostgreSQL major version and postmaster start time against native evidence. Seed runs this inside its transaction; migration CLI checks before executing its driver; the integration suite checks before importing API handlers.
7. Missing/ambiguous native or filesystem evidence fails closed with sanitized errors. No reset operation is enabled; reset/drop/truncate command flags still permanently refuse execution.

The enrollment is an operator-provisioned artifact, not a self-issued environment token. Keep its directory ACL private and do not enroll an existing/shared data directory. Administrators capable of replacing trusted binaries, enrollment and cluster data remain trusted; this is not isolation against a malicious OS administrator. Guard probes and SQL identity checks are not a cryptographic remote-attestation protocol. Keep the verified local server under exclusive operator control for the run.

The migration CLI's --apply path is deliberately restricted to this verified disposable workflow in this phase, including --confirm-reviewed-migrations. Hosted migration execution needs a separately reviewed/approved path; changing NODE_ENV is not a hosted bypass. Offline/dry-run paths remain connection-free. No API routes, successful DTOs, schema identifiers or migration SQL/checksums changed.

## Enrollment and approved command sequence

This run used private operator scripts outside Git:
1. Create a fresh private temp directory and ACL; generate fresh random secrets.
2. Run the installed initdb with SCRAM authentication and a private password file; remove that single input file after successful initialization. Read the stopped cluster's native system ID.
3. Configure only the new cluster for ::1:55432 and SCRAM host authentication; write enrollment evidence and its independent data marker before SQL.
4. Start only that cluster using pg_ctl -D <verified_private_directory> with an explicit private log file.
5. Run assertLocalDatabaseWrite with the migration approval before the first SQL client. The isolated admin then verifies actual data_directory/system ID before creating its new database/roles.
6. Execute the existing reviewed role bootstrap as a fresh non-superuser operator with CREATEROLE/database CREATE; set random login secrets separately. Revoke inherited PUBLIC TEMP only on the new disposable database.
7. Run the unchanged four SQL migrations through the guarded CLI and rerun to verify history/checksums. No R1/historical SQL is discovered.
8. Run the existing guarded seed with its exact seed approval and --credentials-file outside every checkout; seed accounts are generated by the existing seed implementation, not hand-invented results.
9. Run the existing integration suite with exact integration approval, private SEED_CREDENTIALS_FILE and RUN_DATABASE_INTEGRATION=true. Runtime receives vb_app credentials only; MIGRATION_DATABASE_URL is removed from its environment.
10. Collect sanitized results and shut down only the enrolled instance. No reset/reseed of an existing account set is allowed.

From apps/api, after loading the appropriate private environment and approval:
~~~sh
bun db/migrate.ts --dry-run
bun db/migrate.ts --apply --confirm-reviewed-migrations
bun db/seed.ts --apply --credentials-file=<absolute-private-path>
bun test ./test/api.test.ts
~~~

The record/marker are independently provisioned, rather than generated by the guard on the strength of a URL. The private setup scripts are diagnostics for this run, not a committed provisioner or an invitation to reuse old credentials. Preserve manual review of enrollment, bootstrap and target identity for future runs.

## Real seed and runtime results

The guarded seed committed 13 users/accounts: Buyer A/B, eight sellers (Seller A/B and spare sellers included), Moderator, Support and Super Admin. It committed 8 shops and 30 catalog products. A real SQL query found simple published, positive-stock products from all 8 distinct shops, exceeding the three-shop readiness requirement. These figures were captured immediately after seed, before tests changed synthetic data.

Migration history contained exactly four receipts matching the committed manifest. Runtime TEMP/schema CREATE/owner membership were false; migration-history SELECT was true. Final live probes denied runtime table creation, history DROP/TRUNCATE, audit DELETE, refund UPDATE and self-granted vb_owner membership with SQLSTATE 42501. All probes were transactionally protected; none committed a destructive action.

The non-superuser bootstrap succeeded. PostgreSQL's expected automatic creator grant remained ADMIN=true, INHERIT=false, SET=false, granted by vb_native_admin. This is documented platform behavior, **NOT an approved VoxBazaar security policy**. It remains an explicit unresolved administrative risk; no unsupported revocation or managed-role change was attempted.

## Historical database suite results and original application bug

Passed:
- Catalog/categories/filtering/detail/shop queries.
- Registration, duplicate/bad login, refresh rotation/reuse denial and authentication.
- Quote grouping, variant/personalization validation and pickup arithmetic.
- Parent/vendor order persistence, stock decrements, guest access and signed-in ownership.
- Sold-out refusal.
- Seller fulfillment, reviews, product edits/option stock, buyer/seller messaging and seller application.
- Staff permission matrix, seller/listing moderation, synthetic refunds, users/staff/settings/finance/audit operations.

Failed:
- Media upload/serve case: authorized POST /api/media returned an internal error. services.ts derives UPLOAD_DIR from new URL(...).pathname; on Windows the resulting /C:/... path reaches mkdir as an invalid C: component and fails EPERM. The test subsequently fails accessing up.data.url.
- This is an application path-portability bug, not a PostgreSQL privilege failure. No production media/storage code was modified. A separately approved fix should use a platform-correct file URL conversion and focused Windows upload/serve coverage.
- No blanket rerun was attempted against mutated fixtures, and the failing case was not skipped.

All Stripe, webhook, Resend and S3 settings were explicitly empty. Development-mail notices were printed; no real Stripe payment/transfer was initiated. Local no-charge fixtures are explicitly enabled by this existing test suite and do not prove a successful Stripe payment. The runner attempted a preload-based HTTP interceptor, but Bun dispatched the package test script; that attempt is not counted as independently verified network interception. Provider disabling rests on the explicit empty settings and existing fail-closed/local-fixture code paths.

No fresh frontend real-backend suite or browser/proxy integration ran here. This database suite does not establish all three-vendor frontend, suspended-seller or concurrent optimistic-edit scenarios. Those remain separate tests after approved synchronization.

## Required integration synchronization and remaining blockers

Do not modify or switch the integration worktree without approval. Before its real-backend run, review/synchronize:
- apps/api/db/safety.ts, migrate.ts and seed.ts.
- apps/api/test/api.test.ts and database-preparation.test.ts.
- New apps/api/test/disposable-target.test.ts and apps/api/package.json.
- apps/api/.env.example, apps/api/README.md and this report.

Never synchronize private enrollment, controller/environment files, seed passwords, keys, database data or logs. Provision fresh credentials for the next run. The old integration branch's port-5432 guard is still present and incompatible until the approved source changes are synchronized.

Next integration phase: verify the integrated revision and new enrollment; seed a fresh target; run real-backend read-oriented checks first (login/refresh still write session state), then explicitly authorized writes. Use spare-seller suspension/restoration through the existing admin route and independent sessions for Buyer A/B, Seller A/B and staff. Test no-charge three-vendor structure without asserting a Stripe payment. Browser/proxy cookie coverage is separate from the current web suite's direct API requests.

Remaining items at the initial checkpoint (media item now resolved below):
1. Historical Windows media-path failure, subsequently fixed and verified below.
2. Bootstrap ADMIN privilege policy remains unaccepted.
3. Integration branch synchronization and its real API/frontend scenarios require approval and have not run.
4. Supabase PUBLIC TEMP/schema/default ACL/managed-role compatibility, actual operator privileges, Session Pooler forwarding/reserved-session behavior and hosted TLS identity require later separately approved validation.
5. Full Stripe/refund/transfer/tax/dispute lifecycle is not verified and no production payment-safety claim is made.

No schema change, installation, OS/service reconfiguration, external database initialization or Git commit is included in this phase.

## Windows media correction and final verification

The first Windows-native run's 12-pass/1-fail result above is preserved as historical evidence. The media failure is now resolved; no test was removed or marked skipped to obtain the final result.

### Root cause and minimal fix

services.ts used new URL('../../uploads/', import.meta.url).pathname as a filesystem directory and concatenated it with filenames. On Windows this produces /C:/... instead of a native absolute drive path; mkdir failed on the C: component. File serving repeated the same concatenation.

The shared media-path helper now uses Node fileURLToPath for correct drive, separator and percent-decoding behavior, and resolves individual files under the absolute upload directory. Server-generated slash-separated keys retain the same flattened local names and public URL shape. Client File.name is ignored for storage.

Strict name checks reject empty/dot names, traversal components, separators, drive/alternate-stream syntax, percent escapes, control characters, trailing dots/spaces and Windows device names. Unsafe download names return 404 instead of being silently rewritten. Local write validation occurs before directory creation or file writes. The fixed application-owned base directory is not chosen from request input.

Existing upload authentication, buyer denial, MIME allowlist, 10 MB image / 100 MB video limits, response status/envelope, cache header and S3 storage behavior for valid server keys are preserved. No financial, authentication, schema or migration logic was changed by this media fix.

### Focused regressions

50 focused tests passed with zero failures:
- Windows drive and UNC file-URL conversion, spaces, and POSIX absolute path rules.
- Invalid file URLs, null bytes, encoded separators, invalid directories and non-directory storage.
- Safe server-name compatibility, unsafe names/keys and traversal prevention under both path styles.
- Actual Windows temporary-directory creation, byte-for-byte writes and rejection before filesystem effects.

POSIX path rules were exercised explicitly on the installed Windows runtime; this is not a claim that a POSIX server was deployed. Temporary test files/directories were individually removed.

The existing API media case now signs in its own seeded Buyer A, Seller A and Super Admin. It can run first by name without earlier order tests. It verifies anonymous 401, buyer 403, seller/staff 201, stored/read byte equality, ignored untrusted client filenames, unsafe download 404 and unsupported-MIME 422. It removes only its own server-generated files afterward.

The API test process itself now blocks external HTTP and asserts zero attempts in afterAll, replacing reliance on the earlier ambiguous preload attempt. Both real runs passed this assertion. No Stripe/email/storage provider request was initiated.

### Verified disposable environment for the final run

The earlier database already contained changes from its first integration run. It was preserved, still stopped, and was not reset or reseeded. A new private cluster used the same approved enrollment safeguards:
- PostgreSQL 16.15; exclusive loopback [::1]:55432.
- Data directory: C:\Users\PONGOA~1\AppData\Local\Temp\voxbazaar-pg16-native-756e1444d9428c7ce7a1776e2fdde73c\cluster.
- Native system identifier: 7704136382816199764; process PID while running: 6136.
- Dedicated database: vb_disposable_756e1444d942.
- Fresh synthetic admin/operator/runtime/migration secrets and accounts remained outside Git under the private user/SYSTEM ACL.
- The unchanged native guard verified enrollment/data marker, canonical paths, cluster metadata, configured loopback binding, process executable/-D directory and listener ownership before SQL. SQL identity was then checked before writes.
- Existing non-superuser bootstrap, migrations 0001-0004 and checksum-verified no-op rerun passed; guarded seed again verified 13 accounts, 8 shops and 30 products, with usable simple stock from all 8 shops.
- The retained creator ADMIN grant is still recorded with policyAccepted=false. No VoxBazaar privilege-policy acceptance is implied.
- Final shutdown revalidated native identity, stopped only this cluster, confirmed no 55432 listener and confirmed the existing host PID 33932 still owned both 5432 listeners. Both disposable clusters are now stopped.

### Actual final results

| Check | Passed | Failed | Skipped / filtered |
| --- | --- | --- | --- |
| Focused filesystem/media regressions | 50 | 0 | 0 |
| Existing PostgreSQL media case, run first | 1 | 0 | 12 other cases filtered by name |
| Complete existing real PostgreSQL suite | 13 | 0 | 0 |
| Final offline substantive regressions | 463 | 0 | 0 |

Final offline output contains 247 outer passes and isolated child groups of 42, 47, 85 and 46, totaling 467 executions including four wrapper checks. The substantive count is 463 (previous 413 plus the 50 media tests). TypeScript no-emit compilation passed. This final offline run was inexpensive and covered shared services/routes plus the media and safety changes.

All four migration checksums remain unchanged. Hash snapshots confirm the seven preparation files outside the intentionally extended package/test/report files were preserved exactly, including safety.ts and migration/seed entry points. API contracts retain their successful response shape. No R1, frontend, shared-package or integration-worktree file was changed.

### Local commit readiness and remaining approvals

The media blocker is resolved and the combined backend change set is ready for local commit review after final scope/credential checks; no commit is authorized by these test results.

Additional files to synchronize only after approval:
- apps/api/src/lib/media-path.ts (new).
- apps/api/src/lib/services.ts and apps/api/src/routes/misc.ts.
- apps/api/test/media-path.test.ts (new).
- The existing API regression file, offline script and report updates, together with the previously listed preparation changes.

The integration worktree remains unchanged at 4d4b425. Its real frontend/backend checks still require approved synchronization and their own run. Bootstrap ADMIN policy acceptance remains pending. Supabase managed privileges, PUBLIC TEMP compatibility, hosted TLS/Session Pooler behavior and the full provider/financial lifecycle remain unverified. No installation, service/OS change, Supabase connection, live Stripe operation, commit, merge, push or deployment occurred.
