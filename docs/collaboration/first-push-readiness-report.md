# VoxBazaar first-push publication readiness

Final owner clarification reviewed 5 November 2026, Asia/Irkutsk. Target: private [flienschyF/VoxBazaar](https://github.com/flienschyF/VoxBazaar).

**Overall verdict: READY for private source publication.** The owner confirms no VoxBazaar backend/API was ever hosted online and that backend development/demo authentication occurred through localhost on the owner laptop. This is owner-confirmed scope, not independent provider inspection. The connected Supabase development database is a separate real remote service. Its reported password reset/current-consumer consistency and unsupported historical reuse remain unverified development follow-ups. They are not relabeled verified.

No confirmed live credential has been identified in the reviewed source/history candidates. The current source/R2 hashes and five branch refs still match completed checks. On that evidence, private source publication can proceed after separate exact commit/push approval without first proving every historical configuration or repeating the database reset. This is a source-publication decision, not production readiness or rotation signoff. Current decision: `evidence/first-push-decision.json`.

No staging, commit, push, merge, rebase, Git reset, branch/worktree deletion, authorship/history change, invitation, private credential access or remote service/database action occurred. No application source changed and no completed tests/security audits were repeated in this clarification.

## Readiness decision

| Area | Current result | Publication consequence |
| --- | --- | --- |
| R2 and execution packaging | Seven findings resolved; 121/121 independent tests, 21 tables; nine file hashes unchanged and proposal guard passed | Cleared for publishing source drafts. No migration execution authorized. |
| API production guards | 129 offline regressions, 13 API tests, 10 isolated lifecycle checks and typecheck passed; code hashes unchanged | Reviewed active patch ready for exact-path commit approval; historical tips unchanged. |
| Secret/ignore review | Prior scan: 25 commits, 434 historical blobs, zero findings/private candidate paths; 28 ignore cases passed | No identified live-credential publication blocker. Private files remain excluded. |
| Application-backend deployment | Owner confirms NEVER deployed to any online hosting service | Earlier unverified hosted-backend scenario no longer blocks private source publication. |
| Local development authentication | Owner confirms localhost laptop use | Owner-attested local application scope; does not imply every database is local. |
| Supabase development credentials | Remote development connection and prior reset owner-reported; current consumers UNVERIFIED | Development follow-up F1; no rotation-confirmed claim or repeat reset required for first push. |
| Historical reuse | UNKNOWN beyond owner scoped statements; no knowing production reuse reported | Explicit follow-up F2, not a blanket publication blocker. |
| Git/contribution preservation | Five branches, three worktrees and original history/authorship unchanged | Preserve original refs and metadata; no history rewrite. |
| Commit/push authorization | Still absent | Exact commits and first-push refs require separate explicit approval. |

**Stripe integration, Supabase deployment, production-readiness work and later hosted migration implementation are not prerequisites for this private source publication.**

## Independent local verification

The earlier R2 suite was run from byte-identical copies of five reviewed drafts materialized outside the repository. No R2 draft was modified; application hardening described below was subsequently authorized and implemented. The initial sandbox attempt could not start its cluster and was not counted as a passing run. The approved retry outside the sandbox completed in 39 seconds with exit code 0 and **121 passed / 121 total**.

The suite created a new temporary PostgreSQL 16.15 cluster, generated ephemeral authentication, bound to loopback, chose a free port, and proved `cluster_name`, `data_directory`, and server address before making changes. It accepted no existing server address. The subprocess received an allowlisted environment and `--no-env-file`; no existing database URL or credential environment was supplied.

All resource names were run-unique. Foreign-resource refusal checks passed. The final database/role snapshot equaled the initial snapshot; the suite stopped and removed its own marked temporary cluster. No raw credential-bearing output or authentication material is included in the evidence.

See `evidence/r2-independent-tests.json` for sanitized per-check results and source-copy hashes, and `evidence/r2-final-review.json` for all current file hashes, finding dispositions, static checks, preservation checks, and scanner metadata.

## Seven-finding re-review

Locations below are relative to `docs/database/proposals/r2/`.

| ID | Final status | Fix and independently verified coverage |
| --- | --- | --- |
| R2-01: rollback ownership/data loss | RESOLVED | `rollback.sql.draft.txt:26,50,81` uses the complete manifest, checks all 20 nonledger tables for data, verifies the target claim/ledger and table/function/role markers, and refuses foreign objects. Reports-only, audit-only, settings-only, wrong-target and unmarked/foreign-object cases pass. Confirmed data loss remains explicit. |
| R2-02: shared test resources | RESOLVED | `tests/verify-r2.ts.draft.txt:47,88,489` creates and proves its own cluster, uses unique names, refuses adoption and performs ownership-limited cleanup. Reset calls retain the real environment plus opt-in. Independent server-identity and cleanup-snapshot checks pass. |
| R2-03: name truncation | RESOLVED | `tools/reset-local-test-db.ts.draft.txt:13,20` restricts allowed ASCII names to 48 bytes, validates before connecting and rejects reserved/system names. The original 68-byte case and 63/64/49-byte boundary cases are rejected. |
| R2-04: existing-role reuse | RESOLVED | `0002_security.sql.draft.txt:76,93,146` refuses every existing app role, creates a marked NOLOGIN/NOBYPASSRLS role and checks attributes, memberships and exact grants. Preexisting SUPERUSER/BYPASSRLS/member/plain roles, invalid names, ownership and privilege-matrix cases pass. |
| R2-05: ACL scope/rollback contract | RESOLVED with explicit semantics | `0002_security.sql.draft.txt:100,118,184` scopes object revokes to R2, records prior schema/default ACLs and requires the target claim. Rollback deliberately retains schema/default-ACL hardening; it does not restore all prior privileges. Hostile-default, prior-ACL and target-guard tests pass. Actual migration execution is separate future approval. |
| R2-06: search_path | RESOLVED | All three SQL drafts pin transaction-local `search_path` to public. Ownership-sensitive dynamic statements qualify public objects and trigger functions keep their empty search path. The hostile-path regression creates all 21 public tables with no redirected tables. |
| R2-07: unguarded helper/errors | RESOLVED | No exported raw `applySqlFile`; exported reset/apply/drop paths validate opt-in, environment, local target and ownership. Raw application is private and errors strip URLs/listed secrets. Export, guarded-helper and sanitizer checks pass. A hosted migrator remains separate future work. |

All nine R2 files, including PLAN and historical archives, retained their start-of-review SHA-256 values. Claude's editing is complete; the proposal README now reflects the completed review and current packaging.

Current revision 3 includes three SQL drafts, one reset-tool draft, one test-suite draft and PLAN. Neighboring `.sql.proposal.txt` files are superseded early R2 archives, including the 17-table design. `archive-manifest.json` covers only those historical archives and superseded R1; current hashes are in `evidence/r2-final-review.json`.

The `.draft.txt` suffix prevents ordinary SQL/script discovery, not deliberate execution. The source guard passes without being weakened. Checked package scripts, the existing API migration entry point and CI do not automatically execute these proposals. Publication does not authorize migrations, shared-server resets, app-role login changes, or Supabase configuration changes.

Backend integration, the planned target/checksum runner, payment integration and hosted compatibility remain later runtime work. The shared app-role row policy deliberately delegates tenant authorization to the API. None is being treated as a new prerequisite for first source publication.

## Secret scanning and historical credentials

Gitleaks 8.30.1 scans an allowlisted temporary export of branch/tag-reachable historical blobs and tracked/nonignored untracked regular files in all three worktrees. Private credential filenames are rejected before reading and symlinks are not followed. It uses built-in rules with no repository/custom suppressions or baseline, full redaction, ignored inline bypass comments and decoding depth two; built-in exclusions still apply.

The latest result is `evidence/secret-scan-summary.json`: **25 branch-reachable commits, 434 unique historical blobs, zero findings, zero blocked private-file paths, and a stable source snapshot**. The exact candidate text-unit count is recorded there. Source metadata/counts are retained; matching secret values are not copied into reports.

The unchanged existing PDF retains its earlier 15-page visual review and extracted text/link/metadata checks. No credentials were observed. Private Supabase configuration, ignored private environments and external credential stores were never opened.

### Final owner clarification and credential disposition

| Distinction | Recorded fact and limit |
| --- | --- |
| Online application backend/API | Owner confirms VoxBazaar NEVER had its backend/API deployed to an online hosting service. This is owner-attested absence, not a service-account audit. |
| Local development authentication | Owner confirms backend development/demo Admin Dashboard login only through localhost on the laptop. No exact historical session/provider/database linkage was independently observed. |
| Remote development database | Owner confirms Supabase was connected during development and its database password was previously reset. Supabase is not a local fixture, and a local API can connect to it. |
| Remaining unknowns | Owner cannot verify every historical credential configuration or that all consumers use the new password. `JWT_SECRET` history and any reuse outside the reported scope remain unverified; the Supabase rotation/cutover is not marked confirmed. |

The new owner confirmation changes the publication risk assessment. The completed source audit identifies public development defaults, but no confirmed live provider secret/private key for publication. Publishing the reviewed source privately neither deploys a backend nor uses database credentials. Therefore **no additional credential action blocks first push on the current evidence**. Earlier BLOCKED judgments in prior evidence files are preserved as historical assessments; this decision supersedes their publication verdicts without changing their observations or inventing rotation evidence.

The remaining owner follow-ups are specific: **F1**, privately confirm current Supabase consumers use the post-reset secret/configuration version and record applicable pool/session retirement; **F2**, retain unsupported historical nonreuse as UNKNOWN and remediate any identified actual reuse within its affected scope; **F3**, complete normal credential/account and migration-startup review before a future hosted/shared application deployment. None requires private credential disclosure, retired-password testing, an automatic repeat reset or a new deployment before source publication. See [Credential checklist](credential-rotation-checklist.md).

The earlier local metadata snapshot remains limited evidence: no project frontend/API was observed running, a saved rewrite pointed to loopback and local PostgreSQL listeners were not linked to the app. Those observations did not prove that the owner login was mocked or that every database was local. The latest owner statement confirms local backend development and a remote Supabase development connection without claiming exact session routing.

### Production-default prevention: approved active-worktree hardening

The current uncommitted UI worktree now closes the identified code-level gaps. Evidence is in `evidence/production-hardening.json` and the historical-tip matrix remains in `evidence/production-credential-guards.json`. No other worktree or branch ref was changed.

| Protection | Current behavior and regression evidence |
| --- | --- |
| JWT startup policy | `apps/api/src/lib/security-config.ts` is called by `env.ts` before database configuration. Only explicit development/test modes permit a local fallback. Production, staging, preview, missing and unknown modes require signing material of at least 32 UTF-8 bytes and reject published defaults, placeholder words, obvious repetitions and sequences. Fresh subprocess tests prove missing/documented/repeated settings fail before CA access. Owner-generated random material remains required; heuristics cannot prove entropy. |
| Database defaults | Missing nonlocal URLs fail closed; remote authentication must be independent and at least 16 UTF-8 bytes even in development. Nonlocal administrator-role names are refused; verified TLS remains mandatory. Loopback defaults/plaintext are confined to explicit local modes. These are configuration checks, not live role-privilege attestation. |
| Demo seeding and migrations | Legacy `db/seed.ts` and `db/migrate.ts` require explicit local mode, a loopback URL and `VOXBAZAAR_ALLOW_LOCAL_DATABASE_WRITE=1` before any SQL client is imported/constructed. All seed paths, including ordinary nonreset seeding, refuse nonlocal modes. Existing API routes and fixture data are retained. |
| Destructive reset | Raw schema-drop reset was removed. Reset additionally requires explicit test mode, `VOXBAZAAR_ALLOW_LOCAL_DATABASE_RESET=1`, validated ASCII names at most 48 bytes with a test suffix, and verified connected database/server address. A fresh target is created/marked; any existing unmarked target is refused without adoption or DDL. Only tool-marked disposable targets can be recreated. Do not manually mark a valuable database. |
| Test and CI isolation | Default unit tests skip the database suite unless explicitly opted in. `test:api:isolated` creates and proves its own fresh cluster and receives no existing database/provider credentials. CI uses its disposable service and a run-specific absent test database; write/reset/test flags apply only to its test step and are passed through Turbo. |

Independent results: **129/129 offline security/TLS regressions**, API TypeScript check passed, **13/13 existing end-to-end API tests** passed, and **10/10 isolated cluster/lifecycle checks** passed on PostgreSQL 16.15. Migration idempotence, normal seed skip behavior, owned reset/fixture counts, foreign-database data preservation, database/role inventory restoration and cluster cleanup were verified. R2 was not rerun in this task because its nine source hashes are unchanged; the earlier 121/121 result remains applicable. The proposal guard and whitespace checks pass.

The initial sandbox could not start PostgreSQL. The approved retry used the same allowlisted environment outside the sandbox and passed. The failed attempt had no running server; its marked temporary directory was separately verified and removed. No raw child output or credential-bearing logs were published. API upload tests may leave only ignored synthetic fixture uploads.

### Branch and worktree implementation boundary

| Source snapshot | Current production safety assessment | Safe next implementation step |
| --- | --- | --- |
| Uncommitted active UI worktree | New guards and tests pass; existing TLS work is retained. | Review this coherent patch and approve exact paths/destination before committing. These protections are not yet in any branch tip. |
| `main`, `feature/foundation`, committed `feature/ui-ux-redesign` | Historical prefix-only JWT/ordinary-seed gaps remain unchanged. | Preserve these commits for history. Land reviewed guard changes through future commits/PRs before deploying a successor revision; do not rewrite old commits or overwrite main. |
| `fix/backend-security-p0` and `integration/ui-backend-security` in separate worktrees | Existing nonlocal fail-closed loaders, dedicated credential separation, and disposable test seed controls remain. This new weak-pattern/reset regression set has not been ported or certified there. | With separate authorization, adapt the pure validation cases into their existing loaders and safety modules, retain their runtime/migrator architecture and synthetic seed generator, port ignore hardening, and run their own offline/isolated suites. Review a focused new commit/PR; do not replace their migration architecture with the legacy UI tooling. |

The linked worktrees remain clean and byte-for-byte unchanged. Historical publication does not execute these revisions. The owner must select a reviewed deployment revision, explicitly set the correct environment, exclude fixture tooling from release jobs, and privately verify running workers. No source test establishes an existing service's configuration or disables accounts created earlier. This patch does not rotate credentials, invalidate historical JWTs/sessions, or clear UNKNOWN. The latest owner-informed publication decision treats unsupported historical configurations as development follow-up rather than a blanket first-push blocker.

## Git, ignore rules and publication candidates

Root `.gitignore` hardening covers named environment files, private credential stores/keys, generated/cache/render/audit output and backups/dumps while retaining `.env.example` and legitimate source. **28 path cases pass.** No currently tracked file is matched by ignore rules.

The two linked worktrees remain clean and use older committed ignore patterns: ordinary `.env` is ignored but named `database.env` is not. No such private file appears in their exported candidates. Carry reviewed hardening through an approved future commit/PR before new staging there; existing history need not be rewritten.

`git fsck --full --strict --no-reflogs` passes. Exact comparison with `contribution-baseline.json` confirms all 25 original IDs, parents, author/committer identities and dates are unchanged. The active branch, worktree layout, origin and staged state are unchanged. Recovery objects/internal tool refs remain untouched and are not publication candidates.

| Original branch | Exact tip | Reachable commits | Source assessment |
| --- | --- | ---: | --- |
| `main` | `bd6802d84f755d969821fb9bcd23d2eb543cc848` | 1 | Scan passed; eligible historical source, not a current deployment release. No push approval yet. |
| `feature/foundation` | `d06776fbc69d7ef65cf7bf4f2b1d48b58aeab8fe` | 2 | Scan passed; eligible historical source. No push approval yet. |
| `feature/ui-ux-redesign` | `33ace43bf957d9eb081e60037fbdc34e2cddd744` | 11 | Committed tip passed; dirty API/R2/preparation work is not included. No push approval yet. |
| `fix/backend-security-p0` | `c507087d10738ec1d851e041f942cbbcb8945680` | 9 | Scan passed; linked worktree clean. No push approval yet. |
| `integration/ui-backend-security` | `c7131583a528510a7117cd280142a8870f45eb4c` | 25 | Scan passed; linked worktree clean; contains all original branch-reachable history. No push approval yet. |

Counts overlap: 25 distinct original commits total, including two merges. Preserve all five refs; do not replace main with integration, squash history or upload hidden/recovery refs. No branch is implicitly approved for pushing.

HTTPS fetch/push origin is unchanged: `https://github.com/flienschyF/VoxBazaar.git`. Phase 3 verified private ownership and an empty remote; this audit made no remote changes. Recheck owner/privacy and unexpected refs immediately before a separately approved push.

Existing API behavior and prior uncommitted application work are preserved. The newly authorized changes add production configuration validation, local-write/reset safety, regression coverage and scoped CI/documentation updates. Database R2 remains byte-identical. All-Time/Sprint contribution planning and the original Historical/Collaborative baseline remain intact.

## Prepared work and logical commit plan

Issue forms, PR template, seven issue drafts, seven label definitions, contributor/security/workflow documentation and plan-aware setting drafts remain prepared, uncommitted and not activated remotely. No plan upgrade or invitation is implied.

Agree the destination branch/worktree and explicit path list before staging. An isolated preparation branch based on integrated history can keep dirty application work separate; no new branch/worktree was created here.

| Group | Suggested commit | Scope |
| --- | --- | --- |
| C1 | `chore(security): harden credential ignores and add source audit tools` | `.gitignore`, audit/guard scripts, proposal README, preserved manifest and documentation-only packaging. Guard now passes. |
| C2 | `docs(collaboration): prepare team workflow and first-push evidence` | Issue/PR forms, CONTRIBUTING/SECURITY, workflow/issue/label drafts, current report and sanitized evidence. Preserve contribution baseline bytes. |
| C3 | `docs(database): retain reviewed R2 revision 3 proposals` | Current `.draft.txt` sources and PLAN, with old archives distinguished. This publishes design/source, not an implemented migration. |
| C4 | `fix(api): reject unsafe production credentials and guard local database tools` | Coherent runtime/JWT/TLS configuration, guarded seed/migrate/reset helper, offline and isolated API regression tests, verifier work, local examples/docs and scoped CI/Turbo test flags. Review prior TLS changes and reconcile with integrated backend validation before committing. |
| C5 | `fix(api): normalize Windows upload paths` | Existing services change; compare with backend/integration to avoid duplication. |
| C6 | `fix(api): type registration and product validation intermediates` | Existing auth/seller annotations; avoid repeating work already committed elsewhere. |

Exclude temporary clusters, materialized executables, authentication, raw matches, extracts/renders, dependencies, builds, uploads and private configuration from all future commits. A push of the five old tips transfers only committed history; new R2/team scaffolding or dirty API work needs separately approved commits first.

## Exact remaining owner actions

1. **Approve exact commits if uncommitted work should be included.** Choose the reviewed groups, exact paths and destination branch/worktree. Keep unrelated work separate. No staging or commit is authorized yet.
2. **Separately approve exact first-push refs/tips.** After any approved commits, verify the final candidates and remote owner/privacy at execution time, then obtain explicit push approval. Use explicit refs without force/mirror/prune/deletion and preserve every original branch/history entry.
3. **Track nonblocking development follow-ups.** F1: current Supabase post-reset consumer/version consistency and applicable pool/session retirement. F2: unsupported historical reuse stays UNKNOWN; remediate actual affected credentials if identified. F3: credential/account and migration-startup review before future hosted/shared application use. These do not require a second reset, retired-password authentication or completion before this private source push.

Future labels/issues/Project activation and supported branch protection remain separately approved team-setup work. No collaborator invitations are authorized.

**Stop point: READY for private source publication; no remaining credential prerequisite on current evidence.** Historical reuse remains UNKNOWN and Supabase rotation/current-consumer evidence remains UNVERIFIED as follow-up. Exact commit and push approval are still required.
