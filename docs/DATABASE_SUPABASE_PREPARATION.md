# VoxBazaar v3 — Backend and Supabase Preparation

> Hosted compatibility update (2026-11-05): see [SUPABASE_HOSTED_COMPATIBILITY.md](SUPABASE_HOSTED_COMPATIBILITY.md). Historical offline/local results below are unchanged. Do not apply the former PUBLIC TEMP revoke/regrant suggestion to Supabase; managed grants must remain intact. Hosted execution and ADMIN/TEMP policy acceptance remain blocked.

Prepared offline on 2026-11-03. Implementation only: no Supabase/PostgreSQL connection, SQL execution, seed, schema reset, live Stripe operation, Git commit, merge, push or deployment was performed.

## Verified foundation and scope

- Backend worktree: `C:\PROJECT VBAZAAR\voxbazaar-backend-security-p0`, branch `fix/backend-security-p0`, HEAD `695db7d92e4a50e8d3ae5a36d49aafe26e5b9745`, initially clean.
- Main workspace read-only verification: `feature/ui-ux-redesign` at `7c04ba0bef863613be5ade946480bda40effd7bc`; existing untracked `docs/database/` left untouched.
- At final read-only verification, the frontend had independently advanced to 5f1f72d5980cff6f295fe9b0b03d7d3f96c12b4c on the same branch; its untracked docs/database/ remained unchanged. No main-workspace write was performed.
- Claude's configuration, shop restrictions, durable refunds and mandatory listing-version protections are preserved. Type annotations resolve the five existing compilation errors without changing their route behavior.
- Bun REST/custom authentication and existing text IDs, commerce tables, JSON order item snapshots and success responses remain the compatibility baseline. No frontend/shared/mobile files or original R1 proposal were edited.

## Prepared versioned SQL

The authoritative ordered list and exact SHA-256 checksums are `apps/api/db/migrations/manifest.json`. Only the four named files are executable migration inputs. The old `20261102_payment_safety.sql` and `schema.sql` remain unchanged historical sources and are never discovered as migrations.

| Version | Prepared file | SHA-256 |
| --- | --- | --- |
| 0001 | 0001_backend_baseline.sql | 357dbe96d9fdebbfdc15406f41083dcc5be95203c119859930adec42281a0ba8 |
| 0002 | 0002_payment_safety.sql | 0367379ea9fb4be3cbec8a5f5799e60cc8e438e1307e8f60314276a5d92f2835 |
| 0003 | 0003_integrity_indexes.sql | 40c6362c15821c593716981f5a15f37ba6a0413bec92054e9e7017007745e7dd |
| 0004 | 0004_runtime_privileges.sql | c881c6c63068de69b7b039718433bbe72187aaa95c9e049073a4bbb334b3be96 |

0001 reproduces all 15 current tables in `voxbazaar` with namespace-qualified references. No commerce entity is renamed or normalized in this phase. 0002 preserves the two reviewed payment tables, constraints and indexes under that namespace; the runner supplies transaction/lock timeout boundaries. 0003 adds nonnegative money/stock checks, order/payout arithmetic, bounded sale prices, known vendor statuses, JSON container checks, one shop per owner and vendor order per parent/shop, deferred user-shop FK, matching refund parent/vendor FK, provider identity uniqueness and query/FK indexes. It does not repair invalid rows or backfill data.

0004 grants only the runtime operations the existing queries need. Regular identities/content have SELECT/INSERT plus column-scoped UPDATE. Products alone retain DELETE for the existing unused-product delete route. Orders update only payment JSON; vendor orders only status/tracking/history. Audit and refunds are append-only to the runtime; the audit sequence permits nextval via USAGE. Receipt UPDATE is outcome-only. Transfer UPDATE cannot change its operation key, amount, currency, destination or charge. Migration history is read-only to the runtime for seed/integration readiness verification. No runtime TRUNCATE, REFERENCES, ownership or application-schema CREATE is granted.

Checks enforce same-row/composite relationships only; cross-vendor sums, aggregate refund caps, JSON variant/item contents and tenant authorization still depend on existing transactional application logic. Existing public data needs a separate verified adoption/move plan; it is never silently baselined.

## Migration execution design

- Default/no-argument and --dry-run paths only read local files and validate manifest IDs, order and SHA-256 bytes. They do not load API secrets or construct a SQL client. A dry-run cannot say which versions exist on a database.
- Explicit --apply also requires --confirm-reviewed-migrations, a separate MIGRATION_DATABASE_URL and the dedicated vb_migrator login. No DATABASE_URL fallback is allowed.
- One reserved direct/Session Pooler connection holds advisory lock (198616,3001) across the complete plan. A competing migrator fails before initialization. Unlock is attempted in finally; failed unlock discards the session, and connection loss releases PostgreSQL session locks.
- Bootstrap preflight validates role attributes, owner membership separation, private-schema ownership, absence of runtime DDL/TEMP and forbidden legacy public objects. Unversioned non-empty private schemas are refused.
- Each migration uses one transaction with SET LOCAL ROLE vb_owner, an explicit search path, 5-second lock timeout and 60-second statement timeout. SQL plus its schema_migrations receipt commit together. An error stops the plan, retaining earlier committed versions; rerun verifies every receipt before continuing.
- Unknown/gapped history and filename/checksum changes are hard failures. No force, reset, down/drop, automatic retry or baseline-adoption switch exists. Commit uncertainty requires history inspection by an authorized operator before retry.
- The manifest is source integrity metadata, not a cryptographic signature or a full live-schema drift detector. The additive/transactional SQL token guard is not a PostgreSQL parser. All four current migrations are transactional; future concurrent/nontransactional operations need a separately reviewed mechanism.

## Supabase roles and manual bootstrap

`apps/api/db/bootstrap/roles.sql` is prepared manual review material, excluded from migration discovery. It creates fresh named roles, never passwords:
- vb_owner: NOLOGIN, NOINHERIT; owns schema, tables, sequence and migration history.
- vb_migrator: dedicated LOGIN, NOINHERIT; can SET ROLE vb_owner for reviewed migrations.
- vb_app: separate LOGIN, NOINHERIT; no role membership or administrative attributes.

The bootstrap requires elevated Supabase role-management authority. Creating a schema owned by vb_owner can require temporary owner membership for the operator; the prepared transaction grants then revokes that membership. Existing role/schema names cause failure and need review, not silent modification. Review PostgreSQL-version-specific membership semantics and operator authority on a disposable instance before execution.

PUBLIC and Supabase anon/authenticated/service_role/authenticator receive no private-schema usage through this setup. Data API stays disabled, and voxbazaar must stay excluded from exposed schemas. Custom JWTs are not Supabase database sessions. RLS is deliberately not enabled: the Bun API retains buyer/seller/staff authorization and private DB credentials. Never give clients vb_app credentials or make vb_app a member of a privileged/service role.

**Hosted compatibility policy (supersedes the initial TEMP proposal):** Supabase managed services depend on inherited PUBLIC TEMP/CONNECT and public-schema USAGE; do not revoke these or guess replacement service grants. The strict local migrator still requires runtime TEMP=false. Hosted inherited TEMP requires separate risk approval, actual ACL/extension inspection and a separately reviewed executor; the new hosted command is offline-only and cannot apply migrations. Runtime membership, ownership, persistent DDL, history mutation and TRUNCATE restrictions remain required. See the hosted compatibility document for residual risks and exact approval gates.

Provision separate login passwords out of band via reviewed secret management, never SQL files or Git. Neither bootstrap nor this work generated database credentials.

## Connection and operational safety

Runtime configuration supports DATABASE_URL, DATABASE_SCHEMA, DATABASE_POOL_MAX (1..20, default 4), idle/connect timeouts, verified TLS and optional CA file. Migration pool size is fixed at 1. Supabase custom-role pooler usernames with project suffixes are accepted; the database session must actually authenticate as vb_app/vb_migrator. Deployed runtime rejects postgres/owner/migrator logins, missing URLs, public schema, weak TLS and connection-URL override parameters. TLS verifies host/certificate identity; use an approved CA file if required, never rejectUnauthorized=false.

Bun applies pg_catalog,voxbazaar,pg_temp search_path and application_name as connection startup parameters. Manual role defaults provide the matching schema path. Direct connections and Session Pooler (5432) are intended; transaction pooling is explicitly unsupported because migration locking needs one stable session. Pooler forwarding, role defaults and TLS identity remain integration checks.

Explicit development/test retains the legacy localhost URL/public runtime default when settings are absent. The example instead opts into the new private schema. Remote development/test targets require verified TLS, the private schema and the dedicated vb_app role too. This compatibility path is not a deployed security configuration or an existing-data migration.

Docker starts only `bun src/index.ts`; no migration/seed is triggered by API startup. db:setup is now an offline plan. Reset code no longer drops any schema. Seed and integration require exact loopback/disposable targets and separate action approval; substring matching on database names is removed. A forwarded remote connection can look like loopback, so the operator must verify the actual disposable instance before granting local write approval.

## Synthetic seed preparation

Default seed/dry-run generates no passwords and touches no database. Future explicitly approved local seed creates Buyer A/B, Seller A/B and Moderator/Support/Super Admin plus the remaining synthetic sellers needed by the existing eight-shop catalog. Account emails use example.test and names are synthetic. Passwords use independent crypto.randomBytes(24), with a policy prefix, and Argon2id hashing. No known seed passwords remain in the seed fixtures or README.

The seed uses one transaction, an advisory transaction lock and verified full migration history, refusing an existing user set. Credentials may be returned only in memory or, for the explicit CLI, written exclusively to an operator-selected file outside any Git checkout after resolving parent symlinks/junctions. The export is flushed before seeding, so a successful seed cannot silently discard its generated credentials. If the transaction fails or commit is uncertain, retained credentials are not proof that accounts exist; inspect before retry. Windows directory ACLs need manual verification: mode 0600 alone is not an ACL guarantee. No credential export or seed was run here.

## Final-review blocker corrections

The three final-review findings are corrected offline; no SQL, bootstrap, seed or database connection was executed.

- Migration history SELECT is genuinely required by seed/integration readiness checks, which use the runtime connection. Initialization now verifies that schema_migrations is owned by vb_owner, then revokes PUBLIC/runtime table privileges and restores only vb_app SELECT in the same transaction. This runs on fresh setup, fully applied reruns and before applied-history checksum validation, so an error cannot leave a committed revoke-only gap. No runtime history write or DDL grant is added; unexpected ownership is refused.
- Bootstrap now explicitly SET LOCAL ROLE vb_owner for private-schema ACL changes. It RESET ROLEs to the operator and only then revokes temporary owner membership. Login-role configuration follows under the operator identity. Non-superuser requirements now name CREATEROLE, database CREATE and the required role grant/revoke/SET authority, including PostgreSQL-version-specific ADMIN/SET options. No Supabase-managed role attributes or database-wide PUBLIC TEMP/CREATE privileges were changed.
- Credential path validation ignores only ENOENT for missing .git markers. Permission, I/O, ENOTDIR, unknown-code and parent-resolution failures reject before credential writing with a sanitized error. Normal .git directories and Git-worktree .git files remain rejected; parent realpath resolution remains in place. No credentials were generated or exported by the fixes.
- Regression coverage adds 21 cases: 7 ACL/ownership/rollback scenarios, 2 bootstrap authority-ordering scenarios, and 12 credential-path scenarios. ACLs and bootstrap authority use explicit offline models, not PostgreSQL. Filesystem coverage uses nonsecret temporary Git marker fixtures plus injected permission/I/O failures. Tests verify failure paths do not log sensitive error details or reach a modeled credential writer.

Actual PostgreSQL checks remain required: effective table/column/inherited ACLs and ownership, denied history writes/DROP/TRUNCATE, no-op/checksum-failure ACL preservation, grant-failure transaction rollback, and non-superuser bootstrap under the target version's membership rules. PUBLIC TEMP resolution still requires the separately approved compatibility review described above; it has not been applied.

## Verification and remaining blockers

- Pre-review focused offline/security run: **319 substantive cases passed**, 0 failures, plus 4 isolated wrapper tests (323 passing test executions total). Breakdown: database preparation 69; configuration 30; authorization/privacy 42; payment configuration/fulfillment 47; durable webhook/transfer/refund 85; shop status/listing concurrency 46.
- After blocker corrections: **340 substantive cases passed**, 0 failures, plus 4 isolated wrappers (344 total passing executions). Database preparation now has 90 cases; configuration 30; authorization/privacy 42; payment configuration/fulfillment 47; durable payments 85; shop status/listing concurrency 46.
- Focused blocker-only verification: **21 passed**, 0 failed; 69 existing preparation cases filtered out. API TypeScript compilation passed after the code/test corrections. No checks failed in this correction phase.
- API TypeScript: `node node_modules/typescript/bin/tsc --project apps/api/tsconfig.json --noEmit --incremental false` passed. All five original errors are resolved through type annotations.
- Both migration/seed dry-run entrypoints passed with an invalid database sentinel. The opt-in PostgreSQL suite loaded with RUN_DATABASE_INTEGRATION=false: 14 skipped, 0 executed, 0 failures.
- First broader regression run exposed two configuration fixture failures because deployed parsing now requires DATABASE_URL. Only those pure child-process fixtures were supplied synthetic settings; the final full focused rerun passed.
- Git diff/whitespace, route/DTO scope and credential-marker checks passed. Financial services and historical schema/payment SQL remain unchanged from 695db7d; frontend/mobile/shared and R1 are excluded. Full frontend/monorepo CI was not run.


Offline tests model migration protocol/transactions with a fake driver and exercise SQL as strings only. They are not proof of PostgreSQL syntax, ACL effects, locks, rollback semantics, uniqueness, FK timing, Bun encodings, sequence permissions, TLS chains or Supavisor behavior. The existing real database suite is now opt-in and contains no schema/seed/reset execution. It was not run against a database.

Payment safety remains disabled by default. Preserve Claude's refund recovery and existing reconciliation holds; this phase does not verify the full Stripe/refund/dispute/tax lifecycle or make payments production-safe.

## Required before any Supabase connection

1. Approve this diff and the separate disposable PostgreSQL integration phase. Do not initialize voxbazaar-development yet.
2. Review the exact versioned SQL files (currently 0001-0007), role bootstrap, deployment version and current Supabase role/default privileges. Resolve PUBLIC TEMP/CREATE and operator authority with an approved service-role permission plan.
3. Provision a new isolated local disposable PostgreSQL instance and distinct login secrets privately. Verify the target is not a forwarded remote service and contains no real data.
4. Separately approve bootstrap/migration execution there. Test initial apply, safe rerun, checksum tampering, process loss, competing migrators, invalid data rollback, owner/role ACLs, runtime DDL/TRUNCATE denial, audit/financial immutability and all API query privileges.
5. Verify guarded synthetic seeding and the opt-in integration suite using its private generated credentials. Resolve all integration failures before remote access.
6. Separately approve Supabase connection and initialization only after local integration passes. Use exact dashboard host/role connection details, approved CA/TLS, private schema, Data API disabled, no client-visible database credentials and no API-startup DDL.
7. Complete separately approved Stripe test-mode/full financial-lifecycle verification before enabling PAYMENT_SAFETY_ENABLED or any real money flow.

## Modified files

32 changed/new files, all unstaged:

- `.github/workflows/ci.yml`
- `apps/api/.env.example`
- `apps/api/Dockerfile`
- `apps/api/README.md`
- `apps/api/db/bootstrap/roles.sql`
- `apps/api/db/credentials-file.ts`
- `apps/api/db/fixtures.js`
- `apps/api/db/migrate.ts`
- `apps/api/db/migration-driver.ts`
- `apps/api/db/migration-plan.ts`
- `apps/api/db/migrations/0001_backend_baseline.sql`
- `apps/api/db/migrations/0002_payment_safety.sql`
- `apps/api/db/migrations/0003_integrity_indexes.sql`
- `apps/api/db/migrations/0004_runtime_privileges.sql`
- `apps/api/db/migrations/manifest.json`
- `apps/api/db/reset.ts`
- `apps/api/db/safety.ts`
- `apps/api/db/seed-accounts.ts`
- `apps/api/db/seed.ts`
- `apps/api/package.json`
- `apps/api/src/lib/database-client.ts`
- `apps/api/src/lib/database-config.ts`
- `apps/api/src/lib/db.ts`
- `apps/api/src/lib/env.ts`
- `apps/api/src/routes/auth.ts`
- `apps/api/src/routes/seller.ts`
- `apps/api/test/api.test.ts`
- `apps/api/test/config-security.test.ts`
- `apps/api/test/database-preparation.test.ts`
- `apps/api/test/helpers/migration-client.ts`
- `apps/api/test/payment-safety.cases.ts`
- `docs/DATABASE_SUPABASE_PREPARATION.md`

No commit was created. Review the working diff; stop before SQL execution or Git commit.

## Primary technical references

- Bun SQL options, transactions and reserved sessions: https://bun.sh/docs/runtime/sql
- Supabase direct/Session Pooler connections and custom-role usernames: https://supabase.com/docs/guides/database/connecting-to-postgres
- Supabase custom role management: https://supabase.com/docs/guides/database/postgres/roles
- PostgreSQL advisory locks: https://www.postgresql.org/docs/15/explicit-locking.html#ADVISORY-LOCKS
- PostgreSQL privilege inheritance and default TEMP: https://www.postgresql.org/docs/15/ddl-priv.html
