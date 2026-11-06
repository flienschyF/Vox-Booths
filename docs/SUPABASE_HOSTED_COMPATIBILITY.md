# VoxBazaar v3 - Supabase hosted compatibility preparation

Current update (2026-11-06): the approved target is a NEW North Virginia project (us-east-1). Legacy Ohio metadata is excluded. PostgreSQL 17 local rehearsal is now documented in [POSTGRESQL_17_COMPATIBILITY_RESULTS.md](POSTGRESQL_17_COMPATIBILITY_RESULTS.md); hosted behavior remains unverified and all ADMIN/TEMP approvals remain pending. Statements below about the original offline preparation are historical unless marked current.

Prepared offline, 2026-11-05. Integration base: ab6da0550ee44be60a1caf81797f106a0d7b9e57.
No hosted connection, SQL, bootstrap, migration, seed, service startup or Stripe call was performed.
This document proposes policy; it does NOT accept the creator ADMIN or runtime TEMP risks.

## Status and scope

| Item | Status |
| --- | --- |
| Earlier PostgreSQL 16.15/local full-stack evidence | VERIFIED LOCAL, historical; not repeated here |
| Managed PUBLIC TEMP and PG16 creator ADMIN behavior | SUPPORTED BY DOCUMENTATION |
| Actual development project metadata, version, roles, TLS, default/extension ACLs | REQUIRES SUPABASE VERIFICATION |
| ADMIN operator and hosted TEMP policies; future read-only access and later writes | REQUIRES EXPLICIT USER APPROVAL |
| Hosted apply, bootstrap and remote seeding | BLOCKED; no hosted executor is enabled |

The intended hosted target is a new, empty voxbazaar-development project in East US (North Virginia), us-east-1. Its NEW project reference and exact Dashboard endpoints have not been supplied or independently verified. Never reuse the legacy Ohio project, endpoints or credentials. Project name and input-file assertions alone do not establish identity.

The existing local migrate/seed/database integration paths remain tied to their independently enrolled Windows-native PostgreSQL 16 cluster on [::1]:55432. No hosted variable selects a different policy in those commands. Their native filesystem, cluster, process, credential, SQL identity and action-approval checks remain intact. Reset remains disabled. The four migration files and manifest are unchanged.

## PUBLIC TEMP compatibility

Supabase documents that managed services depend on PUBLIC CONNECT and TEMPORARY on the postgres database and USAGE on public. Leave these provider grants intact. Revoking TEMP only from vb_app cannot subtract PUBLIC; NOINHERIT does not subtract it either. The prior preparation suggestion to revoke PUBLIC TEMP and reconstruct service grants is superseded for hosted Supabase.

The pure assessMigrationPrivileges function distinguishes:

- local-disposable: explicit runtime TEMP=false remains mandatory, along with no runtime membership, owner access, persistent schema CREATE or database CREATE.

- supabase-hosted-review: an explicitly supplied PUBLIC TEMP source may be assessed, with all those other denials retained. Missing/contradictory TEMP facts fail closed. Every hosted assessment remains executionAuthorized=false and carries identity, full ACL and risk-approval gates.

For a future hosted assessment, app_other_ddl must describe persistent namespaces; record session temporary namespaces separately. Do not blindly reuse an all-namespace CREATE probe as proof about persistent DDL.

Only the strict local policy is wired into the executable migration driver. The hosted assessment is preparation for a future separately reviewed executor; it is not live verification and cannot grant permission. It does not claim to verify history/TRUNCATE/column ACLs from a limited fact set: those remain mandatory independent hosted gates.

Runtime/startup, bootstrap role defaults and migration transactions now explicitly use pg_catalog,voxbazaar,pg_temp. Explicit pg_temp LAST avoids PostgreSQL's implicit temporary-relation precedence over application tables. Existing role defaults will require an independently approved change if already installed; merely updating source does not alter any database. The legacy local public path similarly becomes pg_catalog,public,pg_temp.

Residual risks if hosted TEMP is later accepted:

- Runtime sessions can create temporary objects and consume disk; large-object and extension PUBLIC privileges also require review.

- search_path is mutable by a session. Its ordering is defense in depth, not protection against a compromised runtime credential or arbitrary SQL execution.

- The backend uses a shared application role and no tenant RLS. Existing application ownership/RBAC remains essential; database credential compromise is not confined to a single buyer.

- If pg_net is installed, inspect inherited queue/response/function privileges without reading queued headers/bodies. Provider guidance warns these can expose secrets or allow outbound requests. Do not guess revokes on managed objects.

- Bound application connections and consider a separately approved role CONNECTION LIMIT. Statement/lock timeouts and application pool caps do not provide a complete storage/resource quota.

Do not weaken the local policy to accommodate hosted services. If zero TEMP is a mandatory security invariant, hosted use stays blocked pending a provider-supported isolation solution.

## Separate offline migration workflow

From apps/api:
~~~text
bun --no-env-file db/migrate-hosted.ts --dry-run
~~~
The package alias is db:plan:hosted. It only reads local migration files and verifies their checksums. It does not inspect database history. The default result has target=null, status=BLOCKED, databaseContacted=false and executionAuthorized=false.

An optional --target-review-file accepts a credential-free JSON review record copied manually from independently reviewed Dashboard metadata:

- format: voxbazaar-supabase-review-v1

- projectName: voxbazaar-development

- projectRef: the actual 20-character project reference from Dashboard, not an example

- region: us-east-1

- environment: development

- dedicatedProject: true, subject to independent verification

- database: postgres

- schema: voxbazaar

- directHostname and/or sessionPoolerHostname: exact supplied Connect-dialog hostnames

Store that review record privately outside Git. Do not put a URL, password, token, approval flag or certificate private key in it. Unknown fields and conflicting names/regions/endpoint formats are refused. Endpoint-format matching and a self-authored dedicatedProject field are NOT identity proof. The planner copies/freezes metadata and hashes its canonical contents with the exact migration metadata. That digest is a review binding, not a signature, trust root or execution approval.

reviewHostedMigrationConnection is a pure helper for future connection review: only a dedicated vb_migrator login, matching reviewed endpoint/project suffix, explicit private schema, port 5432 and verify-full are accepted. It refuses runtime/local-disposable configuration mixed into the operator context. It returns no URL/password and never connects. Even a matching candidate returns identityVerified=false and executionAuthorized=false. The offline CLI needs no credentials and ignores ambient database URLs.

All --apply, --force, supposed approval flags and ambiguous options are refused before target-file loading. There is no automatic retry, bootstrap, seed or startup hook. An environment value containing supabase, a hostname, port, review digest or confirmation string cannot unlock execution.

## Future hosted executor requirements - NOT implemented or approved

Because exact project identity and hosted role authority cannot be proven offline, an executable hosted apply path is deliberately unavailable. Before implementing/enabling one, require independent controls together:

1. Pin the exact Dashboard project reference, dedicated development purpose, region, database, endpoints, reviewed source commit and migration manifest.

2. Separately authorize a read-only inspection. Obtain fresh provider-side identity/settings evidence independently of the candidate URL and user-entered review JSON. PostgreSQL database name postgres, role name and TLS alone do not prove the desired project or lack of shared data.

3. Bind real SQL observations to the verified TLS endpoint, role/session identity and current provider metadata. No universally guaranteed SQL project-reference setting is assumed. If identity cannot be positively correlated using documented provider evidence, STOP.

4. Review actual version, schema/history conflicts, memberships, default/extension ACLs and operator capability; accept or reject ADMIN/TEMP policy explicitly. Empty application schema does not mean the managed database has no Supabase objects.

5. Obtain separate human write approval bound to the exact target, review digest/source and fresh observations, kept outside runtime configuration. Recheck target/role/privileges on the SAME reserved session immediately before writes. Missing/stale/inconsistent evidence refuses execution.

6. Reuse the existing executeMigrations/migrationDriver protocol: one reserved session/advisory lock, verified complete history prefix, exact file checksums, per-migration SET LOCAL ROLE vb_owner and transaction, SQL/history atomicity, bounded timeouts and unlock/discard behavior. A future driver must deliberately apply the separately approved hosted policy; do not bypass the local CLI or invoke the low-level driver manually.

7. Require actual post-bootstrap ACL checks: owner identity, runtime no role/ADMIN edges, migrator only intended owner SET edge, no persistent DDL/database CREATE, no TRUNCATE/history mutation, allowed column grants, private table/sequence/function/default ACLs and no anon/authenticated/service exposure. Preserve history SELECT reconciliation on reruns/checksum failures. Reject unknown tables/history or existing public commerce data.

8. No destructive reset, broad managed-object revocation, existing-data adoption, startup migration, remote seed or production/shared target. Uncertain commit requires authorized history inspection before another attempt.

Do not run standalone migration SQL through Dashboard as a substitute for this protocol: that would lose the runner's checksum/history/lock protections. Future executor and policy changes require code review and offline/hosted validation before a separate initialization approval.

## Proposed trusted ADMIN operator policy - awaiting acceptance

- Bootstrap is manual, elevated administration. Use a tightly controlled dedicated bootstrap principal when provider-supported, or controlled customer postgres administration if required. Its duties are fresh-role/schema creation, reviewed grants, out-of-band credential provisioning and authority verification.

- Separate bootstrap credentials from vb_migrator and vb_app. Keep all passwords and JWT secrets outside Git, command histories/logs and frontend/mobile bundles. Runtime receives only vb_app; operator tooling must not inherit runtime/local-test credentials.

- PG16 automatically records a creator ADMIN grant from the cluster bootstrap superuser (normally supabase_admin on Supabase). SET=false/INHERIT=false do not prevent ADMIN from regranting owner access. Customer postgres cannot be assumed able to revoke provider-granted memberships.

- Releasing the explicit temporary owner grant is still required, but is not proof of zero remaining authority. Record grantor/ADMIN/SET/INHERIT edges after bootstrap. vb_app must have none; vb_migrator intentionally has owner SET but no ADMIN and is a trusted schema-DDL principal.

- Use time-limited operator access, audited manual sessions and private credential custody. Disabling an operator login when idle is a proposed operational action requiring approval; NOLOGIN does not terminate existing sessions or remove incoming SET/ADMIN paths. Neither removing CREATEROLE nor NOINHERIT removes retained ADMIN authority.

- Audit every grant, bootstrap run, source/manifest and outcome without secrets. Review incoming operator memberships and provider postgres authority; a dedicated operator is not a boundary against platform/customer administrators.

- If creation/SET/ownership/ACL changes fail under customer privileges, roll back the bootstrap transaction, retain sanitized evidence and stop. Obtain supported Supabase guidance. Never impersonate supabase_admin, attempt unsupported revocation, broaden runtime privileges or partially baseline unknown objects.

## Connection configuration

The repository supports DATABASE_SCHEMA=voxbazaar, DATABASE_CONNECTION_MODE=direct or session, DATABASE_SSL_MODE=verify-full and DATABASE_SSL_CA_FILE. DATABASE_SSL_CA_FILE is required before connecting to any Supabase host; it must be an absolute path to a file containing only PEM CA certificates and no private key. Offline planning does not read it. URL sslrootcert/options overrides are rejected; use the supported CA-file setting, with no Windows trust-store changes. Validate the certificate chain AND the exact endpoint hostname; never disable rejectUnauthorized or substitute an IP while losing hostname verification.

Direct migration connectivity on 5432 is preferred. The protocol requires session affinity, not necessarily a direct physical endpoint; a shared Session Pooler may be suitable only after validating stable backend PID, advisory-lock lifecycle, SET LOCAL ROLE, transactions, role defaults/startup search_path, identity and reconnection. Never use transaction mode/6543. An environment label or port is not proof of session affinity.

The persistent API may use direct connectivity or shared Session Pooler on 5432 after hosted verification. Direct custom usernames are vb_app/vb_migrator; shared pooler usernames include the exact project suffix. Use separate actual role passwords, not the project's postgres password as a substitute. Do not publish complete credential-bearing strings.

Bun runtime pool defaults to 4 (configurable 1..20), idle timeout 30s, connection timeout 10s, max lifetime 1800s. Migrator pool is 1. Bootstrap defaults set runtime statement timeout 30s, lock timeout 5s and migrator idle-in-transaction timeout 90s; migration transactions use lock 5s and statement 60s. Verify actual installed settings. Budget all API processes/replicas plus provider services against Dashboard limits. Session pool occupancy can be one server connection per held client session.

On Windows, direct Supabase endpoints normally need IPv6 unless an IPv4 add-on is present. The shared Session Pooler offers IPv4. Future approved checks can use existing Windows DNS/network tools and installed clients; no Docker, WSL, VM, software install, firewall, service or OS change is needed. Obtain actual endpoints from Connect, never construct a pooler hostname from the region.

## Exact future read-only preflight procedure - NOT run here

Obtain separate approval for READ-ONLY access before any step below that contacts the project. Keep local seed/integration flags and credentials unset. Do not invoke local native test harnesses or bootstrap/migration/seed scripts.

1. In Dashboard, independently verify project name/reference, specific region, owner/workspace and dedicated development status. Record absence of real/shared data and current Data API OFF/exposed-schema settings; these cannot be proven by a SQL search_path query.

2. Obtain exact direct and Session Pooler endpoints and appropriate CA/certificate information privately. Compare with the reviewed target record, then use verified TLS and existing clients. Read-only connection credentials must be approved for inspection; missing vb_* roles are a finding, not permission to create them.

3. On the identified connection, use a READ ONLY transaction for these catalog-only observations. Never call extension functions, pg_net request functions, nextval, advisory locks, CREATE TEMP, role changes or permission-denial write probes during this phase. Do not dump user rows, function bodies, queue payloads, passwords or token hashes.

The following SQL is REVIEW MATERIAL ONLY, not automatically run by any command:
~~~sql
BEGIN READ ONLY;
SELECT current_database(), current_user, session_user,
       current_setting('server_version_num') AS version,
       current_setting('search_path') AS search_path,
       inet_server_addr(), inet_server_port(), pg_backend_pid();
SELECT ssl, version, cipher
  FROM pg_catalog.pg_stat_ssl WHERE pid = pg_backend_pid();

SELECT nspname, pg_catalog.pg_get_userbyid(nspowner) AS owner, nspacl
  FROM pg_catalog.pg_namespace
  WHERE nspname IN ('public','voxbazaar','net','auth','storage','extensions','vault','cron');
SELECT n.nspname, c.relname, c.relkind, pg_catalog.pg_get_userbyid(c.relowner) AS owner,
       c.relacl, c.relrowsecurity, c.relforcerowsecurity
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='voxbazaar'
     OR (n.nspname='public' AND c.relname IN
       ('users','shops','products','orders','vendor_orders','stripe_webhook_events','seller_transfer_operations'));

SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolreplication,
       rolbypassrls, rolinherit, rolcanlogin, rolconnlimit,
       ARRAY(SELECT setting FROM unnest(COALESCE(rolconfig,ARRAY[]::text[])) AS setting
         WHERE split_part(setting,'=',1) IN
           ('search_path','statement_timeout','lock_timeout','idle_in_transaction_session_timeout')) AS reviewed_settings
  FROM pg_catalog.pg_roles
  WHERE rolname IN ('postgres','vb_owner','vb_app','vb_migrator');
-- PG16+ only, after verifying server version:
SELECT m.roleid::regrole AS role, m.member::regrole AS member,
       m.grantor::regrole AS grantor, m.admin_option, m.set_option, m.inherit_option
  FROM pg_catalog.pg_auth_members m;

SELECT d.datname, pg_catalog.pg_get_userbyid(d.datdba) AS owner, d.datacl,
       a.grantee, a.privilege_type
  FROM pg_catalog.pg_database d
  CROSS JOIN LATERAL pg_catalog.aclexplode(
    COALESCE(d.datacl,pg_catalog.acldefault('d',d.datdba))) a
  WHERE d.datname=current_database();
SELECT r.rolname,
       pg_catalog.has_database_privilege(r.oid,current_database(),'TEMP') AS temp,
       pg_catalog.has_database_privilege(r.oid,current_database(),'CREATE') AS db_create
  FROM pg_catalog.pg_roles r WHERE r.rolname IN ('vb_app','vb_migrator','postgres');
SELECT r.rolname, n.nspname,
       pg_catalog.has_schema_privilege(r.oid,n.oid,'USAGE') AS usage,
       pg_catalog.has_schema_privilege(r.oid,n.oid,'CREATE') AS create_schema_objects
  FROM pg_catalog.pg_roles r CROSS JOIN pg_catalog.pg_namespace n
  WHERE r.rolname IN ('vb_app','vb_migrator','anon','authenticated','service_role','authenticator');

SELECT defaclrole::regrole AS creator, defaclnamespace, defaclobjtype, defaclacl
  FROM pg_catalog.pg_default_acl;
SELECT e.extname,e.extversion,n.nspname,pg_catalog.pg_get_userbyid(e.extowner) AS owner
  FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace;
SELECT name,default_version,installed_version FROM pg_catalog.pg_available_extensions;
SELECT n.nspname,c.relname,c.relacl
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('net','extensions','cron');
COMMIT;
~~~

4. Review available extension functions' signatures/ACLs and effective EXECUTE for vb_app without invoking functions or reading queued content. Inspect PUBLIC grants and all applicable membership paths, not only direct table ACLs. Inspect event-trigger names/enabled states, without running triggers or assuming default grants are universal.

5. If voxbazaar/history or public commerce objects exist, stop for a separate adoption/conflict review. If vb_* roles are absent, post-bootstrap role and runtime ACL checks remain PENDING; read-only queries do not prove ability to create/grant/SET roles or test forbidden operations.

6. For each candidate direct/Session connection, record TLS hostname verification and the current role/database/search_path. Repeat read-only observations on multiple connections/reconnections and compare backend PID within each stable session. This can screen connectivity/session issues but does not prove lock/DDL/bootstrap compatibility. Advisory locks, concurrent migrations, failed grants and denied DDL/TRUNCATE need a separate approved write-testing phase.

7. Record provider identity/settings evidence and sanitized SQL metadata as independent artifacts outside Git. Compare with source/manifest, explicitly classify failures/unknowns and obtain policy approval. Do not advance from a read-only result to writes automatically.

## Verification boundaries

Offline models and source checks are not PostgreSQL, TLS handshakes or provider observations. Existing local guards and fake migration transaction/history ACL tests must pass, along with hosted negative tests, TypeScript, manifest hashes, scope and credential scans. Search-path ordering needs new real local/hosted verification in a separately approved database phase. Earlier local results must remain labeled historical.

The future hosted executor is not ready to run. This change set may be reviewed/committed as offline preparation only after the reported checks pass. No approval of ADMIN/TEMP, hosted initialization, remote synthetic seeding or financial production readiness is implied.

## Verification performed in this preparation

- Focused offline run: 260 passed, 0 failed across hosted compatibility, database preparation/ACL protocol models, native disposable-target models and configuration security. No database integration cases executed.
- API TypeScript: node node_modules/typescript/bin/tsc --project apps/api/tsconfig.json --noEmit --incremental false passed using existing dependencies.
- All four manifest SHA-256 values matched unchanged migration bytes. Native safety.ts, local migrate/seed entrypoints, API routes, web and shared contracts remained unchanged.
- Complete 14-file scope and credential-marker/URL scans passed; git diff --check passed. No staging or commit.
- Initial new-test failure was Bun parameter-array expansion of an empty-array fixture; TypeScript also identified an argument-array fixture typed as individual arguments. Explicit tuple wrapping corrected both. The final 260-case run passed. The first sandboxed TypeScript attempt could not read installed Bun declarations; rerunning with authorized dependency access exposed and then verified the fixture correction. No packages were installed.
- Real PostgreSQL, Supabase identity/ACLs, TLS/session behavior and the changed search_path were NOT tested against a database in this task. No historical integration result is presented as a new run.

## Official references consulted

- Supabase inherited PUBLIC privileges and managed-service dependencies: https://supabase.com/kb/troubleshooting/custom-role-inherits-privileges-that-were-not-explicitly-granted

- Supabase provider-granted creator membership: https://supabase.com/kb/troubleshooting/cant-revoke-a-role-membership-granted-by-supabase_admin-d08922

- PostgreSQL 16 creator ADMIN: https://www.postgresql.org/docs/16/role-attributes.html

- PostgreSQL temporary-schema search order: https://www.postgresql.org/docs/16/runtime-config-client.html

- Supabase direct/Session connections, identity suffixes and IPv4/IPv6: https://supabase.com/docs/guides/database/connecting-to-postgres

- Supabase SSL verification: https://supabase.com/docs/guides/platform/ssl-enforcement

- Supabase Data API controls: https://supabase.com/docs/guides/api/securing-your-api
