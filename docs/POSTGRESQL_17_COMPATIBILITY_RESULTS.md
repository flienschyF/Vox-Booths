# PostgreSQL 17 compatibility and hosted-target preparation

Date: 2026-11-06 (Asia/Irkutsk). Base: 692b6dbdab74030c3203646f7012da53919e0b89. Branch: feature/4-pg17-compatibility. Worktree: voxbazaar-pg17-compatibility. No commit or push is included.

## Binary verification

- Distribution: EDB PostgreSQL 17.11, Windows x64, package revision 5; official PostgreSQL Windows page links to EDB's ZIP distribution.
- Archive: https://get.enterprisedb.com/postgresql/postgresql-17.11-5-windows-x64-binaries.zip
- Publisher checksum: https://get.enterprisedb.com/postgresql/postgresql-17.11-5-windows-x64-binaries.zip.sha256
- Expected and downloaded SHA-256: 80379b2c04d51c30225532e0ae04509899141e9957ed096fe749d7fd9df8f82f
- Size: 381,531,864 bytes. HTTPS certificate verification remained enabled. The checksum file was retrieved independently before the archive download. The vendor checksum also appears in EDB's installer issue 731: https://github.com/EnterpriseDB/edb-installers/issues/731
- Executable file resources and postgres/initdb/pg_ctl --version confirmed 17.11 after archive verification and path-safe extraction. The executables report NotSigned, not a valid Authenticode signature; provenance rests on the publisher-hosted SHA-256 over verified HTTPS, not on Authenticode.
- Extracted into %LOCALAPPDATA%/VoxBazaar/tools/postgresql-17.11-5. No installer, Windows service, registry, PATH, OS trust-store or PG16 installation change.
- pg17-release.json records hashes of all 68 EXE/DLL files in bin. The PG17 native guard checks these bytes before executing metadata tools, checks process ownership, and pins the release version. The provisioner also verifies the archive and files before initdb/startup. Binaries/archives are outside Git.

## Scope and isolation

The existing db/safety.ts, original migrate/seed/reset entry points, role bootstrap, migration driver, migrations 0001-0007/manifest, runtime API, frontend, mobile and shared source are unchanged. PG17 is selected explicitly in the integration harness; it requires its own positive native enrollment, not just a flag. Default PG16 version/name checks remain strict. New PG17 migrate CLI accepts only its own verified disposable targets. No hosted executor was added.

Fresh cluster: PostgreSQL 17.11 on [::1]:55432, private OS-temp data directory, unique run nonce/system identifier, own synthetic roles/databases/credentials, and matching process/listener identity. Native evidence was verified before SQL client construction; SQL system ID, canonical directory, role, port, major version and start-time checks were verified before migration writes. Dedicated runtime and migrator credentials were distinct. Credentials/enrollment/control files remain private outside Git. No existing application database or hosted credential was read.

Two fresh PG17 rehearsal clusters were created during preparation; both were stopped. The final run below includes the actual PG17-only migration CLI and native/SQL checks. The existing PostgreSQL 16 service on 5432 (PID 33932) remained unchanged. No PG16 cluster was started or stopped by this task.

## Final results

| Check | Passed | Failed | Skipped / outstanding |
| --- | ---: | ---: | --- |
| Complete offline API suite | 496 | 0 | 0 |
| Root API test task | 496 | 0 | 15 database entries skipped by offline default |
| Root web tests | 26 | 0 | 0 |
| PG17 primary real database harness | 120 | 0 | 1 separate seed-based API-suite marker |
| PG17 fresh concurrent migration and ACL recheck | 33 | 0 | 0 |
| PG17 role/ADMIN postflight | 13 | 0 | 1 explicit unaccepted ADMIN risk; no tests skipped |
| Root TypeScript | 4 packages | 0 | Uncached |
| PowerShell provisioner syntax/default mode | Passed | 0 | Default does not start a server |
| Gitleaks changed-file scan | 15 source/doc files | 0 findings | Built-in rules; no suppressions |
| Archive-to-release pin validation | 68 EXE/DLL payloads | 0 mismatches | ZIP entries, public manifest and extracted bytes agree |
| Migration manifest/proposal guard | 7 checksums valid | 0 | No migration or proposal changes |

The standalone seeded API suite was NOT run against PG17; its existing seed/guard workflow remains PG16-only. The primary PG17 harness actually exercised authentication/refresh, buyer/seller/staff isolation, real multi-vendor and ten-digit checkout, inventory concurrency, signed webhook deduplication/out-of-order handling, refund races, transfer uniqueness and API financial workflows using synthetic fixtures and mocked provider responses. Do not relabel earlier PG16 seeded/full-stack/browser results as PG17 results.

Clean 0001-0007 apply, exact history receipts, no-op rerun, stale checksum refusal, DDL/history atomic rollback, advisory lock contention, genuinely concurrent fresh migration application and runtime denials passed. Populated 0001-0004 upgrades tested valid backfill/preservation and invalid payment, parent/vendor, refund and item aggregates with rollback and retry. All application functions remained owner-owned, pinned and inaccessible directly to runtime/PUBLIC.

Six PG17-specific checks covered: full runtime/migrator native-to-SQL identity; absent runtime MAINTAIN/pg_maintain grants; transaction_timeout aborting writes and releasing a session advisory lock; statement_timeout cancelling a query while preserving a session; temporary-shadowing positive control with configured pg_temp-last protection; and migration timeout rolling back DDL/history followed by inspected, reviewed retry on a new connection. Positive and negative TLS CA/hostname controls passed.

## Compatibility observations and limits

- No incompatible migration SQL or runtime behavior was observed on PostgreSQL 17.11 in these tests. The migration SQL/checksums needed no edits.
- A PG17 transaction_timeout can terminate the reserved migration connection despite statement_timeout being longer. The test proved rollback/history consistency and recovery after inspection/reconnection. The driver deliberately discards a failed session and may report unlock failure; do not blindly retry an uncertain hosted outcome or disable provider timeouts to force progress. Inspect actual hosted transaction_timeout before future execution.
- PG16+ creator ADMIN authority remains present with SET/INHERIT false and can regrant owner access. The risk probe rolled back and does NOT accept this as VoxBazaar policy. Hosted PUBLIC TEMP policy remains unapproved.
- This is upstream local PostgreSQL, not Supabase-managed PostgreSQL. Managed roles/default ACLs/extensions, actual hosted patch version, Session Pooler session affinity, hosted TLS identity and operator authority remain unverified.
- The old secondary postgres-hosted-compatibility harness is not claimed as a new PG17 run. It still hardcodes 19 relations/four receipts from its historical checkpoint and needs separate count maintenance before reuse with 0001-0007. It was not used here. PG17 shadowing/TEMP/ACL behavior is explicitly exercised by the new primary profile.
- Status actors remain unattributed unless supplied; RLS remains disabled under the approved API authorization architecture. No live Stripe/provider call or financial production-safety claim.
- Migrations/constraints on larger datasets still need a maintenance-window and timeout review.

## North Virginia metadata

The offline hosted planner now validates only us-east-1 and its supplied Session Pooler hostname format. Former Ohio metadata and a mislabeled Ohio pooler fail offline tests. Project name remains voxbazaar-development; a NEW project reference must be independently verified. Metadata validation is not identity proof. No project, hosted credentials or hosted connection was created. All --apply/force paths remain blocked and executionAuthorized/databaseContacted stay false in the hosted planner.

## Reproduction

The approved archive must first be downloaded/verified/extracted at the user-local path above. No software downloader is embedded in the test command. From the repository root, after explicit operator approval:

~~~powershell
powershell.exe -NoProfile -NonInteractive -File apps/api/test/run-postgres17.ps1 -Run
~~~

Without -Run the provisioner only reports its offline default. It refuses occupied port 55432, never accepts an existing data directory or user-supplied target/credentials, and shuts down only the data directory/PID it created and verified. Its bounded child test process writes sanitized logs privately. Two temporary operator commands failed before their target operations: a metadata-fetch command used incompatible JavaScript module syntax, and a root-test output filter was damaged by shell character encoding. Both were corrected. No database assertion failed; the final suites above completed with zero failures.

Ready for a subsequent Draft PR after local scope/security review. No commit, push, hosted access or ADMIN/TEMP policy approval is included.

## Affected files

- apps/api/db/hosted-migration-plan.ts
- apps/api/db/migrate-pg17.ts
- apps/api/db/pg17-release.json
- apps/api/db/safety-pg17.ts
- apps/api/package.json
- apps/api/README.md
- apps/api/test/disposable-pg17.test.ts
- apps/api/test/helpers/postgres17-compatibility.ts
- apps/api/test/helpers/r2-integrity.ts
- apps/api/test/hosted-compatibility.test.ts
- apps/api/test/postgres-isolated.integration.ts
- apps/api/test/run-postgres17.ps1
- docs/POSTGRESQL_17_COMPATIBILITY_RESULTS.md
- docs/SUPABASE_HOSTED_COMPATIBILITY.md
- docs/database/R2_ON_MAIN.md
