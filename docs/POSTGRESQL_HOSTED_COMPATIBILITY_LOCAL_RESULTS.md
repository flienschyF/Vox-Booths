# VoxBazaar v3 - Final local PostgreSQL hosted-compatibility validation

Date: 2026-11-05. Worktree: C:/PROJECT VBAZAAR/voxbazaar-integration.
Branch: integration/ui-backend-security. Tested source HEAD: 9b557440e6099a794348f040cd0e6170c772683b. Initially clean.

## Outcome

49 real PostgreSQL checks passed, 0 failed, 0 skipped. One separate RISK records retained bootstrap creator ADMIN authority; policy remains explicitly UNAPPROVED.
260 relevant offline regressions passed, 0 failed. Final API TypeScript compilation passed.
No Supabase connection, hosted SQL, seed, Stripe call, API/browser/full-stack rerun, service modification, installation, commit, merge, push or deployment occurred.

## Exact isolated environment

- Existing binaries: C:/Program Files/PostgreSQL/16/bin; PostgreSQL 16.15.
- Fresh private data directory: %TEMP%\voxbazaar-pg16-native-<private-run>\cluster.
- Native system identifier: 7704370243701330436. Dedicated database: vb_disposable_d0b85df0f1f8. Schema: voxbazaar.
- Exclusive loopback listener during testing: [::1]:55432, PID 16152.
- Fresh synthetic admin/operator/runtime/migrator/probe passwords were generated only after restricting the private temporary directory ACL to the current user and SYSTEM. No existing/shared credentials were read or used.
- Enrollment and independent data-directory marker/hash, canonical paths, stopped/running native identity, installed executable, -D directory, PID/start time and listener were verified with the unchanged native guard before constructing SQL clients.
- The disposable process owner SID matched the current user. Read-only SQL then verified admin login, database, native system identifier, data directory, loopback address, port, server version and postmaster start time before any user SQL writes.
- Existing host service PID 33932 retained both original 0.0.0.0:5432 and [::]:5432 listeners. No connection or configuration/role/data operation targeted that service. Previous disposable clusters were preserved.

## Bootstrap, migrations and privileges

The current roles.sql completed under a fresh non-superuser NOINHERIT CREATEROLE bootstrap operator with database CREATE. No elevated fallback was used. Distinct vb_app and vb_migrator sessions matched the enrolled target; runtime configuration excluded MIGRATION_DATABASE_URL.
The guarded local CLI first refused inherited PUBLIC TEMP before creating migration history. PUBLIC TEMP was then revoked ONLY on this freshly identified disposable database; no Supabase-managed database or role was involved.
The same guarded command applied migrations 0001-0004. Two subsequent no-op reruns verified receipts/checksums and preserved runtime history SELECT. All migration files/manifest remained byte-for-byte unchanged.

| Version | Receipt SHA-256 |
| --- | --- |
| 0001 | 357dbe96d9fdebbfdc15406f41083dcc5be95203c119859930adec42281a0ba8 |
| 0002 | 0367379ea9fb4be3cbec8a5f5799e60cc8e438e1307e8f60314276a5d92f2835 |
| 0003 | 40c6362c15821c593716981f5a15f37ba6a0413bec92054e9e7017007745e7dd |
| 0004 | c881c6c63068de69b7b039718433bbe72187aaa95c9e049073a4bbb334b3be96 |

All 18 private tables including history, plus the audit sequence, were owned by vb_owner. Runtime had TEMP=false, database CREATE=false, schema CREATE=false, no role memberships or administrative attributes, no history mutation, no table TRUNCATE and no unauthorized DROP/ALTER.
Real runtime operations inserted/updated/read one synthetic user and appended an audit row using its sequence. Refund/webhook/transfer SELECT and allowed zero-row outcome updates executed. These are privilege/query checks, not a new financial-lifecycle or populated-refund/transfer transaction acceptance test.
History was SELECT-only at both table and column ACL levels. Audit/refund mutation, immutable webhook identity and transfer key/amount changes were denied. Local anon/authenticated/service_role/authenticator stubs lacked private usage/access; these stubs do not reproduce hosted managed privileges.
vb_migrator retained only the intended vb_owner membership: SET=true, ADMIN=false, INHERIT=false. This is trusted DDL authority, separate from runtime.
The creator edge had grantor vb_compat_admin, ADMIN=true, SET=false, INHERIT=false. Its presence matched expected PostgreSQL 16 behavior and was recorded as RISK, not accepted security policy. No attempt was made to revoke provider-managed authority.

## Search-path and shadowing regression

Raw role-default and configured runtime connections both resolved search_path as pg_catalog,voxbazaar,pg_temp (whitespace normalized). Actual application SELECTs resolved voxbazaar.users; the current schema was pg_catalog, as expected from the explicit first entry.
A dedicated vb_shadow_probe login received TEMP and read-only access to users/history ONLY within this disposable cluster. vb_app never received TEMP. The probe had no persistent schema CREATE, owner membership or runtime/migrator credentials.
The probe created same-named temporary users and schema_migrations tables. With the application-configured path, queries still returned the private synthetic user and all four real history rows. current_schemas(true) was pg_catalog,voxbazaar,pg_temp_11.
A positive control intentionally omitted explicit pg_temp in the PROBE session and observed its temporary decoy. Restoring pg_temp last restored private-table resolution. This proves the test exercised actual PostgreSQL temporary-object precedence; it is not a newly observed failure of the configured path.
An administrative transaction created attacker-owned vb_app ($user) and vb_untrusted schema decoys, made them readable, and assumed vb_app with the configured path. Its unqualified query still resolved the private table. The entire fixture transaction rolled back, and catalog queries confirmed both decoy schemas were absent.
Runtime DDL/TEMP/ownership restrictions remained intact after all probes and the final migration rerun passed. search_path remains mutable by an authorized SQL session: this test does not establish protection against compromised database credentials or arbitrary SQL execution.

## Complete real-check results

| Status | Check |
| --- | --- |
| PASS | Native enrollment plus SQL system identifier, data directory and connection identity |
| PASS | Current bootstrap succeeds under non-superuser NOINHERIT CREATEROLE operator |
| PASS | Distinct runtime and migration sessions match independent native enrollment |
| PASS | Inherited PUBLIC TEMP is detected and strict local migration refuses before history DDL |
| PASS | Local TEMP is false; no application/persistent DDL or database CREATE |
| PASS | Guarded local migration command applies 0001-0004 |
| PASS | Checksum-verified no-op rerun preserves history SELECT and receipts |
| PASS | All application tables/sequence/history remain vb_owner-owned |
| PASS | Bootstrap role defaults and raw/runtime startup paths explicitly put pg_temp last |
| PASS | Runtime inserts, updates and unqualified reads hit private application tables |
| PASS | Runtime denied private schema CREATE |
| PASS | Runtime denied public schema CREATE |
| PASS | Runtime denied database CREATE schema |
| PASS | Runtime denied CREATE TEMP |
| PASS | Runtime denied history INSERT |
| PASS | Runtime denied history UPDATE |
| PASS | Runtime denied history DELETE |
| PASS | Runtime denied history TRUNCATE |
| PASS | Runtime denied history DROP |
| PASS | Runtime denied history ALTER |
| PASS | Runtime denied users TRUNCATE |
| PASS | Runtime denied audit UPDATE |
| PASS | Runtime denied audit DELETE |
| PASS | Runtime denied refund UPDATE |
| PASS | Runtime denied refund DELETE |
| PASS | Runtime denied webhook identity UPDATE |
| PASS | Runtime denied transfer amount UPDATE |
| PASS | Runtime denied transfer key UPDATE |
| PASS | Runtime denied owner SET ROLE |
| PASS | Runtime denied migrator SET ROLE |
| PASS | Runtime denied bootstrap SET ROLE |
| PASS | Runtime denied owner self-grant |
| PASS | Runtime denied migrator self-grant |
| PASS | Runtime denied self CREATEROLE |
| PASS | Runtime retains only SELECT on migration history, no column-write or any table TRUNCATE |
| PASS | Runtime refund/webhook/transfer reads and permitted outcome updates still execute |
| PASS | Local stub anon lacks private schema usage and record access |
| PASS | Local stub authenticated lacks private schema usage and record access |
| PASS | Local stub service_role lacks private schema usage and record access |
| PASS | Local stub authenticator lacks private schema usage and record access |
| PASS | Runtime has no administrative attributes or membership; migrator has only intended non-ADMIN owner SET |
| RISK | Creator retains ADMIN regrant authority; policy remains UNAPPROVED |
| PASS | Creator ADMIN-only grant is recorded as expected PG16 behavior, never policy acceptance |
| PASS | Independent TEMP probe role cannot gain persistent DDL or runtime credentials |
| PASS | With explicit pg_temp LAST, real temporary users/history cannot shadow private tables |
| PASS | Shadow-test positive control proves implicit pg_temp precedence; restoration protects private table |
| PASS | Untrusted and dollar-user schemas cannot redirect configured runtime queries |
| PASS | Final migration rerun and effective local TEMP=false survive shadow probes |
| PASS | Hosted planner --apply rejects locally without constructing a hosted client |
| PASS | Stopped only enrolled cluster; original 5432 listeners unchanged |

## Offline and static checks

- bun --no-env-file test ./test/hosted-compatibility.test.ts ./test/database-preparation.test.ts ./test/disposable-target.test.ts ./test/config-security.test.ts: 260 passed, 0 failed; database/provider environment credentials unset.
- node node_modules/typescript/bin/tsc --project apps/api/tsconfig.json --noEmit --incremental false: passed using existing dependencies.
- Initial harness compilation flagged Bun fetch.preconnect typing on the network blocker. The type annotation was corrected before the first SQL connection; the final compilation passed. No real PostgreSQL check failed.
- Hosted planner --apply refusal was tested without a hosted connection. Windows guard/entrypoints, production code, four migration bytes/manifest, frontend/shared contracts and R1 were not changed.
- Credential/value scans and git diff --check passed. Only the new standalone test harness and this report are intended repository changes.

## Cleanup and retained evidence

The harness closed all SQL pools, revalidated native enrollment/PID and stopped only its pg_ctl data directory. Independent native postflight confirmed the same system identifier, state shut down, no postmaster.pid and no 55432 listener. Original port-5432 listeners still belonged to PID 33932.
The machine-specific private path is deliberately omitted. Protected evidence remains outside Git under %TEMP%\voxbazaar-pg16-native-<private-run>: isolation-before.json, isolation-running.json, compatibility-results.json, compatibility-run.log and bootstrap.log. Controller/environment/enrollment files, credentials and cluster data remain private; their contents are not copied into the repository. Global HTTP fetch was blocked; outgoing attempts: 0.

## Remaining hosted boundaries and recommended next step

VERIFIED LOCAL: current bootstrap, migration apply/reruns, ACL denials, strict local TEMP policy, configured search-path resolution and controlled shadowing resistance.
REQUIRES SUPABASE VERIFICATION: exact project identity/version, dedicated/empty development status, current Data API OFF and exposed schemas, real managed memberships/default/extension grants, role authority, TLS hostname/CA behavior and Session Pooler startup/session/lock handling. Local cleartext loopback testing does not verify hosted TLS.
REQUIRES EXPLICIT USER APPROVAL: ADMIN operator policy, hosted inherited TEMP risk, any project access, later bootstrap/migrations and eventual hosted executor implementation/execution. No risk acceptance is inferred from these PASS checks.
BLOCKED: hosted --apply remains unavailable; no hosted executor, bootstrap or remote seed was enabled.
Recommended next phase is a separately approved READ-ONLY Supabase preflight following docs/SUPABASE_HOSTED_COMPATIBILITY.md. Use independently verified Dashboard identity/exposure plus approved catalog/TLS/session observations; do not create roles/schema, take migration locks, seed or run denial/write probes during that phase.
The earlier 13 real backend, 10 frontend/backend and 9 browser/proxy results remain historical; they were not rerun or counted in the 49 checks above. Financial/provider production readiness remains outside this phase.

STOP for review. No commit or Supabase access is authorized by this report.
