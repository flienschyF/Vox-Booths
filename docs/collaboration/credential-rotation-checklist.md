# Credential checklist and owner publication decision

Updated 5 November 2026, Asia/Irkutsk. **First-push verdict: READY for private source publication. Historical credential reuse: UNKNOWN beyond the scoped owner statements. Supabase reset/current-consumer consistency: UNVERIFIED.** No rotation is marked confirmed.

Current decision and provenance: `evidence/first-push-decision.json`. Earlier BLOCKED judgments are superseded as publication decisions; their observations, test results and unresolved facts remain historical evidence. No credential values, connection strings, tokens, hashes of secrets or private credential contents are recorded.

## Final owner clarification

| Topic | Owner statement and evidence limit |
| --- | --- |
| Application backend/API hosting | The owner confirms VoxBazaar has NEVER had its backend/API deployed to any online hosting service. This is an owner attestation, not independent provider/account inspection. It concerns the VoxBazaar application backend, not the existence of Supabase as a remote service. |
| Development authentication | The owner confirms backend development and demo Admin Dashboard login occurred only through localhost on the owner laptop. Record this as **owner-confirmed local application development/authentication**. Exact historical session routing and real-versus-fixture provider were not independently observed. A localhost application can use a remote database. |
| Known production reuse | The owner reports no knowing reuse of VoxBazaar demo/staff passwords or development JWT secrets for a real production service. Do not turn this into an exhaustive verified nonreuse claim. |
| Supabase development | The owner confirms the existing remote Supabase development database was connected during development and its password was previously reset. It is a **remote development service**, not a local disposable PostgreSQL fixture. |
| Remaining limits | The owner cannot independently confirm every historical credential configuration or that all database consumers use the new password. Those items remain UNKNOWN/UNVERIFIED; no rotation or complete cutover is declared confirmed. |

## Publication decision and remaining credential scope

The owner-confirmed absence of an online application backend removes the earlier unverified hosted-backend scenario as a blanket blocker. The completed source audit found no confirmed live provider credential/private key in the publication candidates; documented demo credentials and development defaults are already identified as source examples. Private credential files remain excluded and unread. Source and R2 hashes and the five branch refs still match the completed checks. Publishing this reviewed source to the existing private repository does not deploy an API, connect to Supabase or change authentication.

For that bounded source-publication decision, the remaining historical and consumer-consistency unknowns are **nonblocking development follow-ups**. This is a scope/risk judgment based on the audit and owner attestation, not new verification of those unknowns. The earlier blanket rule that every UNKNOWN must be resolved before private source publication no longer applies.

| Credential category | Current factual status | Before private first push |
| --- | --- | --- |
| Demo/staff passwords | Local development application use owner-confirmed; no knowingly reused production credential reported; exhaustive historical nonreuse still unverified. Accounts may have existed in the remote development database. | No additional account rotation is required solely for the reported localhost use. Future shared/external application use requires review of actual development accounts and privileges. |
| Development JWT fallback and supplied `JWT_SECRET` | Fallback is mode-gated in the reviewed active patch. No hosted VoxBazaar application backend existed per owner. All historical configurations and any reuse outside this project remain unverified. | No deployed VoxBazaar JWT fleet must be rotated before source publication. Do not mark every historical signing configuration verified or assume development mode proves network isolation. |
| Database examples and Supabase password | Real remote development database; prior password reset owner-reported. Current `DATABASE_URL`/`MIGRATION_DATABASE_URL` references and all-consumer cutover remain unverified. No confirmed live database credential was identified for publication. | Record F1 below as development follow-up. No new reset or retired-password authentication test is required for first push. |
| Ephemeral API/R2 test authentication | Previously identity-proven isolated local audit runs and cleanup; verified only within those runs. | Cleared within that scope; no new tests required here. |
| In-memory mock-auth fixtures | Standard loopback test-harness scope, no database/provider credential; not independent proof of the owner session provider. | No provider credential rotation implied by the fixture itself. |

**Credential actions required before first push: none on the current recorded evidence.** This does not certify production deployment readiness or all historical credential use.

## Specific remaining owner actions

### Before any commit or first push

1. Approve the exact commit groups, paths and destination branch if the reviewed uncommitted preparation/hardening work is to be included. No staging or commit is authorized yet.
2. Separately approve the exact first-push refs/tips to the existing private repository. The publication operator should verify the approved candidates and repository owner/privacy at execution time. No push is authorized yet.

### Development follow-ups; not first-push blockers

- **F1 — Supabase consumer consistency.** Privately confirm active `DATABASE_URL` and `MIGRATION_DATABASE_URL` consumers, where present, reference the post-reset credential version. Use a provider reset record, secret/configuration-version assignment or consumer-cutover record and applicable pool/session retirement. Record only role category, non-sensitive service alias, time, opaque version label and outcome. Do this before relying on or sharing current database configuration. Do not provide values, URLs or secret fingerprints. No retired-password attempt or automatic second reset is needed.
- **F2 — Remaining historical reuse.** Keep unsupported historical categories UNKNOWN. Review the relevant scope before future externally hosted/shared application use. If actual reuse/exposure is identified, rotate or disable only the affected real credentials/accounts through the owner trusted process and record a sanitized result. The current statement does not verify all historical configurations.
- **F3 — Future deployment.** Use a reviewed successor revision, explicit production mode and independent signing/database credentials; exclude demo seeding, review privileged development accounts and reconcile Docker/migration startup before deploying. Preserve historical commits and use reviewed new commits/PRs. This is later deployment work.

## Rotation instructions if a follow-up identifies affected real credentials

- **Accounts:** use the trusted account-reset/administration mechanism; disable unused privileged demo accounts, set independent generated passwords as applicable and revoke required sessions/reset tokens. A source seed guard does not disable existing accounts.
- **JWT:** use independent cryptographically random signing material suitable for the algorithm; for HS256, at least 32 random bytes of entropy. Update all affected workers, remove old-key acceptance and revoke required refresh/reset sessions. Record version/rollout/revocation outcomes without token text or secret fingerprints.
- **Database:** the authorized owner uses the provider credential-management process, privately updates affected consumers and retires required old pools/sessions. Provider reset and configuration-cutover records can verify the action without trying a retired password. A prior complete, verified reset need not be repeated.

No rotations, private-file reads, service connections, migrations, seeds or resets are authorized or performed by this checklist update. Unrelated Stripe/mail/storage credentials have no exposure finding and no forced rotation requirement. Stripe integration and Supabase deployment are not prerequisites for this source push.

## Existing audit evidence and controls

The unchanged active patch passed 129 offline security/TLS tests, 13 API tests, 10 isolated lifecycle checks and the API typecheck. R2 remains byte-identical to the independently reviewed 121/121-test revision with all 21 tables preserved, and its proposal execution guard passed. The completed Gitleaks audit reports 25 branch-reachable commits, 434 historical blobs and zero findings; a pattern scan cannot prove historical nonreuse. These checks were not rerun for this documentation-only clarification.

Historical branch tips retain their earlier source controls: some can display demo hints in production when explicitly enabled, and legacy ordinary seeding lacks the current guard. The owner attestation establishes no online application-backend deployment; those source paths do not establish an actual incident. They remain future deployment considerations, not a requirement to rewrite old history. See `evidence/production-credential-guards.json` and the readiness report for the branch/worktree plan.

## Historical source inventory

Paths are repository-relative. The same path can have different contents on historical branches; the earlier source assessments identify that difference.

| Category | Affected source/documentation paths | Relevant environment names | Classification and real-service consequence |
| --- | --- | --- | --- |
| Fixed buyer/seller demo passwords | `apps/api/db/fixtures.js`, `apps/api/db/seed.ts`, `apps/api/README.md` | No dedicated password environment setting in the legacy seed; `NODE_ENV` controls part of its behavior | Hardcoded demonstration credentials in baseline/legacy history. Potentially real if the seed was used against a persistent service or the same passwords were assigned elsewhere. Do not assume these accounts are local merely because they are documented as demos. |
| Fixed privileged staff demo passwords | `apps/api/db/seed.ts`, `apps/api/README.md` | No dedicated legacy staff-password environment setting; `NODE_ENV` | Hardcoded demonstration credentials with potentially privileged impact if reused. Prioritize real staff/admin accounts when resolving reuse. |
| JWT development signing fallback/example | `apps/api/src/lib/env.ts`, `apps/api/.env.example`, `apps/api/src/lib/auth.ts` | `JWT_SECRET`, `NODE_ENV` | The source fallback/example is a published development default. A real deployment using it could accept forged access tokens. The actual externally configured signing secret was not inspected. |
| Loopback database connection defaults | `apps/api/src/lib/env.ts`, `apps/api/src/lib/database-tls.ts`, historical `apps/api/src/lib/database-config.ts`, `apps/api/.env.example`, `apps/api/README.md` | `DATABASE_URL`; `MIGRATION_DATABASE_URL` where the hardened database configuration is used | Demonstration/fallback database authentication is embedded in historical source/examples. A real role using the same authentication needs owner review/rotation, even if its server is reached through loopback or a tunnel. Actual runtime/migrator credentials remain unread. |
| Disposable CI database authentication | `.github/workflows/ci.yml` | `POSTGRES_PASSWORD`, `DATABASE_URL` | Fixed test-service configuration scoped to the workflow's disposable local PostgreSQL service. No rotation is needed for a discarded job service itself. If copied into a persistent service, treat that service as potentially affected. |
| Legacy API test credentials | `apps/api/test/api.test.ts` | `DATABASE_URL`, `JWT_SECRET` where set by the test harness | Synthetic test inputs, not evidence of an active credential. Legacy runners check a test-looking database name but do not prove isolation; do not describe those runners as safe for any live/shared target. Reuse outside the test context requires review. |
| Configuration/TLS negative-test fixtures | `apps/api/test/config-security.test.ts` on hardened branches; `apps/api/test/database-tls.test.ts` in the active worktree | `JWT_SECRET`, `DATABASE_URL`, `NODE_ENV`, `SUPABASE_CA_CERT_PATH` as applicable | Synthetic configuration values and deliberately invalid key/certificate inputs. They are test data, not confirmed live credentials. The public CA/path setting is not a signing secret or database password. Do not reuse test inputs in a deployment. |
| Frontend mock authentication fixtures | `apps/web/tests/support/fixture-api/server.mjs` | No required real-service credential setting for these mock values | Synthetic mock accounts. Their presence alone does not require rotating an unrelated active service; copying a fixture password into a real account changes that assessment. |
| Generated synthetic seed passwords on hardened branches | `apps/api/db/seed-accounts.ts`, `apps/api/db/seed.ts`, `apps/api/db/safety.ts` | `NODE_ENV`, `LOCAL_DISPOSABLE_TEST`, `LOCAL_DATABASE_WRITE_APPROVAL`, `DISPOSABLE_DATABASE_NAME`, `DISPOSABLE_DATABASE_EVIDENCE` | Per-run generated synthetic passwords, not the old fixed defaults. Source guards restrict seeding to explicit test mode and approved disposable local targets. Any private seed output remains outside this audit and was not opened. |
| R2 isolated-cluster authentication | `docs/database/proposals/r2/tests/verify-r2.ts.draft.txt`, `docs/database/proposals/r2/tools/reset-local-test-db.ts.draft.txt` | `VBX_PG_BIN`, `VBX_ALLOW_LOCAL_TEST_RESET`, `NODE_ENV` are test configuration, not passwords | Generated ephemeral credentials for the suite's own identity-proven cluster. The independently verified cluster was removed after 121/121 tests. These have no active service to rotate unless someone separately reused a generated value elsewhere. |
| Actual externally configured service credentials | `apps/api/src/lib/env.ts`, `apps/api/src/lib/services.ts`, `apps/api/src/lib/database-config.ts` where present, and placeholder slots in `apps/api/.env.example` | `JWT_SECRET`, `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | References to real secret inputs, not inspected values. Provider-secret example slots are empty rather than published working tokens. No current audit finding establishes exposure of these external values. Do not bulk-rotate unrelated provider credentials without evidence or owner-established reuse. |

`SEED_*` password-setting names were not found in the audited historical seed/config paths; do not invent them as rotation targets. `NODE_ENV`, disposable-target flags, and CA paths are controls/configuration, not secrets that need password rotation.

