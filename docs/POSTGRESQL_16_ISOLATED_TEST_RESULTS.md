# VoxBazaar v3 - Isolated PostgreSQL 16 Integration Results

Initial checkpoint: 2026-11-03. Final role review: 2026-11-04. Backend: fix/backend-security-p0 at 95cfbf48ef1962325795809760ab119a833f9153.

## Outcome

Initial real-PostgreSQL checkpoint: 59 distinct checks passed and one strict zero-membership assertion failed. That historical failure is retained below. The 2026-11-04 documentation-led review established that zero membership contradicts PostgreSQL 16 creator-grant semantics. The corrected focused run passed 13 checks, with zero failures and one separately reported ADMIN-authority RISK. No bootstrap-policy acceptance is implied.

The existing database suite remains blocked: disabled discovery reported 14 skips, zero executed cases, zero failures. No usable isolated container/VM is available. The private native cluster is stopped again. Supabase readiness remains BLOCKED pending explicit bootstrap policy acceptance, completion of that suite and hosted privilege/pooler/TLS review.

## Isolated environment

- PostgreSQL 16.15 native binaries from C:/Program Files/PostgreSQL/16/bin.
- Fresh cluster, separate postmaster PID 15808, bound ONLY to [::1]:55432.
- Cluster system identifier: 7703824583479786356.
- Private data directory: C:\Users\PONGOA~1\AppData\Local\Temp\voxbazaar-pg16-caca28f79edf4c91ad46016cf55352c0\cluster.
- Databases: vb_isolated_caca28f79edf and vb_isolated_caca28f79edf_concurrent.
- The original service stayed running as PID 33932 on IPv4/IPv6 port 5432. No connection, credential read, reset, stop or configuration change was made to that service.
- Controller/startup credentials were newly generated, kept outside Git under a user/SYSTEM-only Windows directory ACL, and never logged. No Supabase/shared credentials were used.
- Every runner invocation checked the private marker, postmaster PID/port, native cluster identifier and OS listener ownership before constructing a SQL client; SQL provenance then confirmed server version, address, data directory, role and cluster identifier.
- The disposable server has been STOPPED. Its private temporary data, local TLS keys and diagnostic artifacts remain ACL-protected for review. No Windows service was registered for it.

## Migration and transaction results

The exact committed migration files were loaded through the real Bun SQL migration driver. All four history receipts matched the file/manifest hashes. Fresh apply, safe no-op rerun, checksum-failure SELECT preservation, failing-DDL/receipt rollback, ACL-revoke rollback, held-lock rejection and concurrent first apply passed. No DROP SCHEMA or reset script was used.

| ID | File | SHA-256 |
| --- | --- | --- |
| 0001 | 0001_backend_baseline.sql | 357dbe96d9fdebbfdc15406f41083dcc5be95203c119859930adec42281a0ba8 |
| 0002 | 0002_payment_safety.sql | 0367379ea9fb4be3cbec8a5f5799e60cc8e438e1307e8f60314276a5d92f2835 |
| 0003 | 0003_integrity_indexes.sql | 40c6362c15821c593716981f5a15f37ba6a0413bec92054e9e7017007745e7dd |
| 0004 | 0004_runtime_privileges.sql | c881c6c63068de69b7b039718433bbe72187aaa95c9e049073a4bbb334b3be96 |

PUBLIC TEMP was initially inherited and correctly blocked migration preflight. TEMP was then revoked from PUBLIC ONLY on the two newly created databases in this disposable cluster. There are no Supabase infrastructure services here; this local result does not prove a hosted privilege change is compatible.

## Effective permissions

| Identity | Observed permissions |
| --- | --- |
| vb_owner | NOLOGIN, NOINHERIT; owns all 18 private tables including history and the audit sequence. No SUPERUSER/CREATEROLE/CREATEDB/REPLICATION/BYPASSRLS. |
| vb_migrator | LOGIN, NOINHERIT; intended vb_owner membership and SET ROLE behavior work. No administrative role attributes. |
| vb_app | LOGIN, NOINHERIT; no owner/migrator membership, schema/database CREATE or TEMP. Runtime queries succeeded. |
| Migration history | vb_app SELECT=true; table writes and column INSERT/UPDATE/REFERENCES=false. Actual INSERT/UPDATE/DELETE/ALTER/DROP/TRUNCATE attempts were denied with SQLSTATE 42501. |
| Audit/refunds | Runtime audit INSERT plus sequence use succeeded; UPDATE/DELETE were denied on audit and refund tables. |
| Payment operations | Webhook outcome and mutable transfer updates succeeded; transfer amount/key and webhook identity updates were denied. |
| anon/authenticated/service_role/authenticator | Local identity stubs only; all lacked private-schema USAGE and private-record reads were denied. Supabase managed-role memberships are not reproduced. |
| Bootstrap operator | Explicit temporary SET/INHERIT access was released, but the PG16 creator ADMIN-only grant remains. Strict zero membership was not achieved. |

No RLS was enabled. Real backend queries worked through the intended private-schema grants and search_path.

## Database-backed regressions

Authentication/session rotation for seven synthetic buyer/seller/staff identities passed. Two-vendor checkout, parent/vendor persistence, buyer-ID ownership despite a matching contact email, seller isolation, staff permission checks, guest-message privacy, concurrent inventory decrements, concurrent signed webhook deduplication, cancellation/late-success reconciliation, concurrent refund reservation/finalization, persistent transfer uniqueness and transfer/refund exclusion passed.

Payment services used the real PostgreSQL store with injected synthetic provider responses. External fetch was blocked and its counter remained zero. No Stripe API, Resend, shipping or other external service was called. This does not replace Stripe test-mode or the full three-vendor financial lifecycle acceptance gate.

## TLS

A disposable CA/server certificate was generated only inside the private test directory. Local PostgreSQL TLS was enabled without changing the OS trust store. Both a positive TLS control and the application CA/TLS configuration succeeded; untrusted-chain and wrong-identity clients were rejected. Supabase certificate chains, Session Pooler forwarding and hosted connection limits remain unverified.

## Failures, skips and harness corrections

- Historical strict zero-membership FAIL is preserved in the initial-checkpoint table. The final role review supersedes that expectation with documented creator-grant assertions plus an explicit unresolved RISK.
- Existing test/api.test.ts: 14 cases NOT RUN. The existing service owns port 5432 and the safety guard intentionally permits no alternate port. No guard bypass, temporary weakening, or source rewrite was used.
- Initial harness preflight rejected PostgreSQL inet text ::1/128. It was corrected to accept only the two exact representations ::1 and ::1/128, before creating the test database.
- Initial permission probes asserted error.code=42501. Bun exposes the driver wrapper code there and the server SQLSTATE in error.errno. The 20 denials were rerun with the correct SQLSTATE assertion and all passed; their initial records were retained privately.
- A Bun fetch type assertion was corrected in the new harness; final API TypeScript compilation passed.
- The Windows startup wrapper retained an inherited output pipe after the server became ready. Native PID/listener/system-identifier checks were used to finalize the private controller. The wrapper exited after verified private-server shutdown. This was test-infrastructure behavior, not a database/bootstrap failure.

## Required before further database work

1. Explicitly accept the dedicated bootstrap-operator ADMIN policy, or obtain provider-supported privileged cleanup. The failed zero-membership expectation is corrected; risk acceptance is still required. Do not silently broaden or rewrite hosted role privileges.
2. Provide an isolated container/VM/network namespace with its own loopback port 5432 to run the unchanged 14-case integration suite. Do not stop the existing host service or weaken its guards to make those tests run.
3. Separately approve Supabase access. Verify the actual PostgreSQL version, bootstrap operator authority, createrole_self_grant, managed-role memberships/default ACLs, private-schema exposure and the project-wide PUBLIC TEMP/CREATE plan.
4. Verify real Supabase Session Pooler and certificate behavior, and independently complete the full provider/financial lifecycle before enabling real payments.

## Historical checkpoint checks - 2026-11-03

The table combines the original run and focused rechecks by check name; corrected permission results supersede their initial harness-only false failures. Raw attempt reports remain private. The strict membership failure is preserved as historical evidence and superseded only by the documented final role review.

| Result | Check |
| --- | --- |
| PASS | Native and SQL server provenance matches the fresh PostgreSQL 16 cluster |
| PASS | Committed role bootstrap under a non-superuser operator |
| PASS | Application-configured direct connection authenticates as vb_app |
| PASS | Default inherited PUBLIC TEMP blocks migration preflight |
| PASS | Private-database TEMP resolution removes the runtime DDL path |
| PASS | Apply the exact committed migrations 0001-0004 |
| PASS | Migration history and SHA-256 receipts match the committed manifest |
| PASS | Safe no-op rerun preserves vb_app SELECT on migration history |
| PASS | Applied checksum mismatch fails closed and preserves readiness SELECT |
| PASS | A failed migration rolls back DDL and its history receipt together |
| PASS | Real ACL revoke rolls back when a transaction fails before regrant |
| PASS | A held advisory lock rejects another migrator without changing history |
| PASS | Concurrent independent migrators serialize or reject safely |
| PASS | All private tables and sequences are owned by vb_owner; RLS is not accidentally enabled |
| PASS | Effective vb_app grants have no schema/database CREATE, TEMP or owner membership |
| PASS | anon cannot read private application records |
| PASS | authenticated cannot read private application records |
| PASS | service_role cannot read private application records |
| PASS | authenticator cannot read private application records |
| PASS | Runtime denied: CREATE in private schema |
| PASS | Runtime denied: CREATE in public schema |
| PASS | Runtime denied: CREATE TEMP table |
| PASS | Runtime denied: TRUNCATE history |
| PASS | Runtime denied: DROP history |
| PASS | Runtime denied: ALTER history |
| PASS | Runtime denied: INSERT history |
| PASS | Runtime denied: UPDATE history |
| PASS | Runtime denied: DELETE history |
| PASS | Runtime denied: UPDATE audit |
| PASS | Runtime denied: DELETE audit |
| PASS | Runtime denied: UPDATE refunds |
| PASS | Runtime denied: DELETE refunds |
| PASS | Runtime denied: UPDATE transfer amount |
| PASS | Runtime denied: UPDATE transfer key |
| PASS | Runtime denied: UPDATE webhook identity |
| PASS | Runtime can append audit using its sequence and update allowed financial columns |
| SKIP | Existing 14 database integration cases |
| PASS | Synthetic fixtures commit under runtime grants and deferred user/shop FKs |
| PASS | Real authentication and sessions for buyers, sellers and staff |
| PASS | Real multi-vendor checkout persists parent, two vendor orders and inventory |
| PASS | Another buyer cannot claim an order by matching its contact email |
| PASS | Seller order access stays scoped to its own shop |
| PASS | Staff order permissions remain enforced against real data |
| PASS | Guest message submission cannot retrieve an email-matched history |
| PASS | Concurrent real inventory transactions cannot oversell |
| PASS | Signed concurrent webhook deliveries commit one receipt and payment effect |
| PASS | Out-of-order failure/cancellation/success preserves inventory and reconciliation holds |
| PASS | Concurrent refund reservation records one refund and releases pending state atomically |
| PASS | Persistent transfer operation uniqueness prevents duplicate mock provider sends |
| PASS | Refunds cannot race an existing durable seller transfer operation |
| PASS | No external fetch/Stripe API was invoked |
| PASS | Generate disposable TLS fixtures without changing the OS trust store |
| PASS | Positive TLS control validates the test CA and certificate identity |
| PASS | Application TLS/CA configuration works on the exact IPv6 disposable target |
| PASS | TLS rejects an untrusted certificate chain |
| PASS | TLS rejects a mismatched certificate identity |
| PASS | Two independent migrators safely apply a fresh database exactly once |
| FAIL | Non-superuser bootstrap releases temporary owner membership and keeps migrator authority |
| PASS | Retained creator ADMIN grant does not automatically inherit or SET owner privileges |
| PASS | Effective history table and column ACLs are read-only after all real tests |
| PASS | All locally simulated Supabase API roles lack private-schema usage |

## Final role review - 2026-11-04

The PostgreSQL 16 documentation was consulted before changing the test expectation. The historical failed assertion and raw attempt reports are retained; they are not silently relabeled as passing. Only the new standalone harness and this report changed. The source bootstrap, production safety guards, migrations and prior commits remain untouched.

### Root cause and supported disposition

The real pg_auth_members record identifies grantor vb_isolated_admin, OID 10 (this private cluster's bootstrap superuser), grantee vb_bootstrap_operator and granted role vb_owner. Its options are ADMIN=true, SET=false, INHERIT=false. These facts exactly match PostgreSQL 16's automatic grant to a non-superuser CREATEROLE creator. A plain REVOKE under the creator removes its explicit temporary grant; it does not remove the separate bootstrap-superuser-granted ADMIN edge.

ADMIN is retained role-administration authority. In the focused test, the operator regranted itself SET access, successfully assumed vb_owner, and then deliberately rolled back the entire probe. A subsequent catalog query confirmed the sole original ADMIN-only edge was restored. Neither the successful probe nor the corrected expectation constitutes approval of that authority.

PostgreSQL documents that a non-superuser creator cannot revoke/change this automatic grant. Supabase documents that its customer postgres role is not a true superuser, while having some additional platform privileges. Therefore a normal customer operator cannot be assumed able to remove the creator edge. No documented supported exception was established, no hosted privileges were probed, and revocation on Supabase is NOT VERIFIED. Obtain provider guidance if removal is mandatory; do not assume access to supabase_admin or alter a managed role.

Recommended policy, awaiting explicit acceptance: use a dedicated bootstrap operator as a trusted administrative principal, separate from vb_app and vb_migrator, with tightly controlled credentials, restricted access and incoming memberships, and audited manual use. Keep bootstrap credentials out of API/frontend/test runtime environments. Disable operator login when idle and handle existing sessions through supported controls if adopted; NOLOGIN alone does not remove membership authority or prevent SET ROLE by another authorized principal. Removing CREATEROLE alone likewise does not erase ADMIN membership. Any privileged cleanup is a separately reviewed action, not part of this validation.

The role checks now require the exact automatic grantor/options rather than zero membership. An explicit RISK result is emitted after the rolled-back self-grant probe. PASS assertions check expected platform behavior; RISK remains an unresolved deployment policy decision. The runner reports risk totals separately and may exit zero with a nonzero risk count; exit zero is not a release/readiness approval.

Sources consulted:
- [PostgreSQL 16 role attributes](https://www.postgresql.org/docs/16/role-attributes.html).
- [PostgreSQL 16 role membership](https://www.postgresql.org/docs/16/role-membership.html).
- [Supabase superuser limitations](https://supabase.com/docs/guides/database/postgres/roles-superuser).
- [Supabase managed roles](https://supabase.com/docs/guides/database/postgres/roles).

### Runtime versus migration authority

vb_app has no role membership or administrative attributes. Real SQL attempts to SET ROLE to owner/migrator/bootstrap/admin, self-grant owner/migrator, or enable CREATEROLE were denied with SQLSTATE 42501.

vb_migrator intentionally has SET=true on vb_owner, ADMIN=false and INHERIT=false. It successfully assumed owner for migration-history reads. It could not grant owner membership to vb_app, create a role, or assume bootstrap/admin roles. It is still a trusted DDL principal: claiming that it cannot independently assume vb_owner would contradict the approved migration design. A compromised migrator can change owner-controlled schema, functions and ACLs. Never place this credential in the running backend or frontend.

### Focused real PostgreSQL results

The same private cluster was verified stopped, checked for its marker, native system identifier and loopback configuration, and restarted only on [::1]:55432 (new PID 27304). No database was initialized or reset. Only role postflight checks ran; the 59 previously passing checks were not repeated. The cluster was stopped again after the checks. Original host service PID 33932 remained on port 5432.

13 focused checks passed, zero failed, and one explicit RISK was recorded. TypeScript no-emit compilation passed. No Supabase, Stripe or external application endpoint was contacted. Private evidence is results-role-validation.json and shutdown-final-role-validation.json in the existing protected temporary directory.

| Result | Focused check |
| --- | --- |
| PASS | Native and SQL server provenance matches the fresh PostgreSQL 16 cluster |
| PASS | Role attributes and intended runtime/migrator separation match the bootstrap |
| PASS | Bootstrap owner membership exactly matches the PG16 automatic creator ADMIN grant |
| PASS | Retained creator ADMIN grant does not automatically inherit or SET owner privileges |
| PASS | Explicit security-risk probe: creator can regrant owner SET authority, then roll back |
| RISK | Bootstrap creator retains regrant authority; dedicated operator policy acceptance is still required |
| PASS | Runtime has no role membership, ADMIN edges, CREATEROLE or inherited owner authority |
| PASS | Runtime cannot SET owner, migrator, bootstrap operator or cluster administrator |
| PASS | Runtime cannot self-grant owner/migrator membership or enable CREATEROLE |
| PASS | Migrator has only the intended non-ADMIN, non-inherited owner SET membership |
| PASS | Migrator can explicitly assume owner for migrations; this is trusted DDL authority |
| PASS | Migrator cannot grant owner membership, create roles or assume bootstrap/admin roles |
| PASS | Effective history table and column ACLs are read-only after all real tests |
| PASS | All locally simulated Supabase API roles lack private-schema usage |

## Existing integration suite - still blocked

The restriction is an explicit fail-closed condition in apps/api/db/safety.ts: seed/integration writes require loopback PostgreSQL on port 5432, no URL options, a matching nonreserved DISPOSABLE_DATABASE_NAME, DATABASE_SCHEMA=voxbazaar, and the exact action-specific LOCAL_DATABASE_WRITE_APPROVAL. External service credentials must be absent. Loopback/port checks alone do not prove isolation; independent native/container provenance is still required.

Available-tool review found no Docker or Podman CLI, no corresponding known executable or service, no VirtualBox/VMware CLI at the inspected locations, and no Hyper-V management command/service. wsl --list --quiet reports WSL is not installed. No usable isolated container/VM was established and no infrastructure was installed. Existing host PostgreSQL on 5432 was never used.

Disabled discovery was verified with RUN_DATABASE_INTEGRATION=false and an unreachable sentinel URL: Bun reported 0 pass, 14 skip, 0 fail. These are skipped executions, not database-backed passes (the count includes Bun's unnamed suite entry). Their status remains BLOCKED.

Exact setup needed, subject to infrastructure approval:
1. Provide an isolated VM with its own loopback, or a disposable PostgreSQL 16 container with a fresh tmpfs/empty ephemeral PGDATA. Pin the image/version and verify its native cluster identifier, process/container identity, database and roles before issuing SQL.
2. For Docker, use a private network namespace without host networking or published database ports. A database container can use --network none and listen only on 127.0.0.1:5432. Run Bun tooling/API/tests in that SAME namespace via --network container:<verified-db-container>; a normal separate container using hostname "db" would fail the unchanged loopback guard. Use a fresh private secret mount and no host database data mounts.
3. Use matching Bun/dependencies and a reviewed export of this backend commit plus the harness, not a writable mount of either active worktree. Keep export/source read-only where possible and outputs/credentials in separate private scratch storage. No shared/Supabase credentials or network forwards.
4. Create a unique disposable database, bootstrap fresh application roles, resolve PUBLIC TEMP/CREATE only inside it, and apply the four verified migrations using vb_migrator. Generate new random role/account credentials. Do not reuse the existing private cluster's credentials.
5. Run the unchanged guarded seed and test commands below with approval scoped to the verified database. Remove the disposable environment after collecting sanitized results; no reset of any existing database.
6. For combined UI testing, run the reviewed frontend build and a browser/test driver inside that same environment/namespace, or use a VM-local browser. Keep database, API and frontend unexposed to public networks. Do not stop the host PostgreSQL service or alter guards as a workaround.

## Remaining database security assessment

| Item | Local evidence / remaining limit |
| --- | --- |
| PUBLIC TEMP and schema CREATE | Existing preflight correctly refused inherited TEMP. Revocation was tested only on newly created private databases. Supabase Auth/Storage/other infrastructure compatibility is NOT VERIFIED; a separately approved privilege plan is required. |
| Runtime escalation | Focused real role-switch/self-grant attempts were denied; vb_app has no membership or CREATEROLE. Migrator owner access is intentional trusted DDL authority. Bootstrap ADMIN authority remains a policy RISK. |
| Ownership isolation | Real API buyer/seller/staff checks passed in the prior run. The shared vb_app database role can read multiple tenants; no per-buyer database RLS was added or claimed. A compromised runtime DB credential is not tenant-isolated by RLS. |
| Reruns, history, rollback | Prior real apply/rerun/checksum-rejection/history SELECT and DDL/receipt/ACL rollback tests passed. No rerun was necessary for this test-only expectation correction. Manifest checks are not full schema-drift detection. |
| Concurrent migrations and advisory locks | Prior held-lock rejection, concurrent rerun and two-migrator fresh apply passed on direct connections. Process loss, network partitions and hosted pooler reconnect behavior are not fully validated. |
| Refund/transfer consistency | Prior real PostgreSQL locking, refund reservation/finalization, transfer uniqueness and transfer/refund exclusion passed with synthetic provider callbacks. Distributed provider/database atomicity and the full financial lifecycle remain unverified. |
| TLS identity | Prior real local CA/application configuration and rejected wrong-chain/wrong-identity clients passed. No hosted certificate-chain or pooler certificate test occurred. |
| Supabase privileges | API-role stubs demonstrate local ACL denial only; managed memberships, default ACLs, extensions, actual version/operator authority and exposed-schema settings require hosted validation. |
| Session Pooler | Source permits direct/session modes and rejects transaction mode/6543. Supabase documents session mode preserving session state, while transaction mode cannot preserve session advisory locks. Actual Bun startup search_path/application_name forwarding, custom-role suffix authentication, TLS, prepared statements, reserved-session locking, reconnects and pool capacity remain NOT VERIFIED. Prefer reviewed direct migration connections until that validation is complete. |

Supabase's connection documentation supports direct/session connections for persistent session state and recommends certificate identity verification. It does not prove this project's actual configuration passes. See [Supabase connection modes and TLS](https://supabase.com/docs/guides/database/connecting-to-postgres).

## Combined frontend/backend disposable integration plan - not executed

Use a new disposable environment described above. No frontend changes are proposed or made here; obtain the frontend build/export from its owner, record its reviewed revision, and keep Claude's worktree untouched.

| Process / setting | Required value or boundary |
| --- | --- |
| Shared local settings | NODE_ENV=test (or explicit development for interactive UI), DATABASE_SCHEMA=voxbazaar, DATABASE_CONNECTION_MODE=direct. Only verified local loopback may use DATABASE_SSL_MODE=disable; separately exercise verify-full with a local CA. |
| Migration process only | MIGRATION_DATABASE_URL authenticates as vb_migrator with an independently generated secret; max pool 1. Manual bootstrap credentials are separate again. |
| Runtime / seed / suite | DATABASE_URL authenticates as vb_app to 127.0.0.1:5432/<unique_disposable_name>, with no URL options. Do not pass migration/bootstrap credentials to API or frontend. DATABASE_POOL_MAX=4 initially. |
| Guarded write targets | DISPOSABLE_DATABASE_NAME equals the exact generated name. LOCAL_DATABASE_WRITE_APPROVAL is seed:<name> only during seed, then integration:<name> only during the database test process. RUN_DATABASE_INTEGRATION=true only for that process. |
| Secrets / providers | Fresh JWT_SECRET and random credentials loaded from private files, never printed. STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, RESEND_API_KEY, S3_BUCKET and storage credentials absent; external egress blocked. PAYMENT_SAFETY_ENABLED=false. |
| API | PORT=4000, WEB_URL=http://localhost:3000, PUBLIC_API_URL=http://localhost:4000, exact CORS_ORIGINS=http://localhost:3000; local COOKIE_SECURE=false, COOKIE_SAMESITE=Lax. All listeners stay inside the isolated environment. |
| Frontend | Port 3000; API_URL=http://localhost:4000; NEXT_PUBLIC_API_URL empty to retain same-origin /api proxy and refresh-cookie behavior; NEXT_PUBLIC_SITE_URL=http://localhost:3000; NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY empty; NEXT_PUBLIC_SHOW_DEV_ACCOUNTS=false. Database URLs/secrets never belong in frontend configuration. |

Execution order, only after provenance and target review:
1. Read-only preflight: verify process/cluster/database identity, new role attributes/memberships, schema ownership, absence of shared data and database/SQL grants. Review the offline migration plan. No automatic bootstrap/startup migration.
2. Approved setup writes on the fresh target: manually review/execute the existing role bootstrap, provision separate secrets out of band, resolve private-database PUBLIC TEMP/CREATE, then apply migrations and verify exact history/checksums. No R1 or historical schema execution.
3. Guarded seed: use bun db/seed.ts --apply --credentials-file=/run/vb-private/seed-credentials.json with the exact seed approval. File must be outside every Git checkout, exclusively created, with a private directory and 0600 permissions (review ACLs on Windows). The existing seed refuses an existing account set and uses a transaction/advisory lock; on failure/uncertain commit, inspect before retry rather than reset or rerun blindly.
4. Synthetic identities: seed already creates Buyer A/B, Seller A/B plus additional catalog sellers, Moderator, Support and Super Admin with independent random passwords. Suspended Seller is NOT created by the seed. After the unchanged 14-case baseline (or in a separate freshly seeded UI database), use the existing authorized admin seller-review route to suspend an extra synthetic seller with an explicit synthetic reason. Keep Seller A/B approved; verify the resulting shop status. Do not change seed data before baseline tests that expect the original catalog.
5. First application checks are read-only: inspect runtime SELECT grants and issue GET health/catalog/shop requests through API and frontend proxy. Login/refresh, even when preparing a read-oriented UI session, write authentication/session state and belong to the next disposable-only stage.
6. Enable write scenarios only on the disposable database: auth/refresh/logout; Buyer A/B cross-order/message denial; Seller A/B isolation; Suspended Seller restrictions; Moderator/Support/Super Admin permissions; then checkout/inventory/financial mock workflows. Separate browser sessions per actor. Verify API statuses, response shapes and cookie behavior through the frontend proxy. The unchanged suite explicitly enables ALLOW_UNPAID_TEST_ORDERS for synthetic no-charge fixtures; any interactive use of that flag is local-test-only and is never financial-readiness evidence.
7. Collect sanitized results and shut down the disposable environment. Do not include credential files, database dumps, local keys or synthetic login passwords in Git or reports.

Commands below are a PLAN ONLY, from apps/api inside the verified isolated namespace, with the appropriate private process environment already supplied. None were executed in this phase:

~~~sh
bun db/migrate.ts --dry-run
# Dedicated migration environment; explicit reviewed confirmation required:
bun db/migrate.ts --apply --confirm-reviewed-migrations
# Runtime environment, seed:<name> approval, private credentials destination:
bun db/seed.ts --apply --credentials-file=/run/vb-private/seed-credentials.json
# Runtime environment, integration:<name> approval, RUN_DATABASE_INTEGRATION=true,
# SEED_CREDENTIALS_FILE=/run/vb-private/seed-credentials.json:
bun test ./test/api.test.ts
~~~

API startup remains bun src/index.ts. Frontend startup uses its reviewed build's existing command. Startup must not run migrations or seeds. A successful local run does not authorize Supabase access, commit, deployment or real payments.


## Repository scope and usage

- Added apps/api/test/postgres-isolated.integration.ts: explicit operator runner with --run and a private --control-file. It is not part of the automatic offline suite. Full mode requires a fresh private cluster; --recheck and --postflight remain subject to the same provenance checks.
- Added this report, extended during the 2026-11-04 final role review with documented assertion disposition, explicit risk, blocked-suite setup and combined integration plan. The runner now reports RISK separately and writes final role results to a new private artifact, preserving original failed records. No existing backend implementation, migration, safety guard, frontend/mobile/shared code, R1 proposal or lockfile was modified.
- No commit, merge, push or deployment was performed.

Primary reference for PostgreSQL 16 creator ADMIN behavior: https://www.postgresql.org/docs/16/role-attributes.html
