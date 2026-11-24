# SQL proposal policy remediation — 2026-11-12

**GO for independent re-review. No commit, publication, hosted execution or activation is authorized by this remediation.**
Evidence: **Pending publication**. Earlier review records below retain their original source identities.

## Exact correction

- Rename docs/database/proposals/CONNECT_ONBOARDING_OPERATIONS.sql → docs/database/proposals/CONNECT_ONBOARDING_OPERATIONS.sql.draft.txt with identical 6,068 SQL bytes. SHA-256: cba49457619277522bd381daf72b5a028158660865e1f241004a6ca54fb2c4fc.
- Update the one PostgreSQL test-loader URL and verifier SCOPE filename.
- Regenerate four current Phase2 manifest/report outputs. No production, numbered migration, package/deployment, frontend or shared-contract change.
- The guard, archive manifest, historical archives and .gitattributes are unchanged. No exception or suppression was added.

The old .sql suffix was independently reproduced as the executable-draft denial. The .sql.draft.txt form follows the existing documentation convention and excludes ordinary SQL/script discovery. No runtime/deployment consumer used the original path. The isolated test loader resolves the reviewed bytes; it was not executed against a database in this task.

## Identity

- Original published PR60: 0d290456e448d756400680970bbe163b16ea1fc5, unchanged.
- Historical published tree: 947b7b886e15e72946a81a91cb9d362d2aca9577; not the new proposed tree.
- Previous source: 512ffeee3df2711424fb96a98f2e1611d4146abc661bfd98d60ba68506103798.
- New source: 993b3ac9cf37009ce0b79b09892e2b9c768a320a1b48c13271762d711ade45f3.
- New read-only tested snapshot: 27e950e2a6d5db344b294d57f20605f1d404eb838b198a23433abfcb4d35d228.
- Proposed tree, final hashes and exact patch are in the external remediation archive. No tree hash is embedded in its own versioned payload. Git records the rename; all changes remain local and uncommitted.

## Fresh validation

- SQL guard exit 0. Unchanged negative probes reject an executable .sql draft, a package-script reference and changed archive bytes (expected exit1); restored copies pass. No SQL is executed.
- Static migration policy loads 0001–0007 and verifies hashes/order; migration/executor source is unchanged.
- Loader integrity proves the new URL reads the same proposal hash; runtime/deployment references: zero.
- Backend 644 pass, including 66 policy, 17 transport and 58 Stripe child cases. Frontend unit/contract 74 pass. API/web/shared TypeScript PASS. Zero failures/skips.
- Complete source captured before execution and read-only in a non-shared disposable copy; fresh dependencies from an isolated offline cache, without another worktree node_modules.
- Build, real-browser/real-API PostgreSQL gates and provider tests were not rerun. This path-only change leaves SQL and runtime semantics unchanged. Database migration execution is prohibited in this task. Earlier full gates are not claimed for the new identity.
- Final manifest/blob proof, scoped Gitleaks scan, whitespace and protected-worktree checks are recorded in external final-verification.json.

## Database and release boundaries

This is still an unapplied, unnumbered proposal. Byte-identical definitions retain restricted vb_app columns, database-owned immutable first_dispatch_at, sticky review, legacy_unknown history and immutable bindings. Older installations require separately reviewed additive upgrades. Rollback must preserve operation history/bindings; no reset/rollback SQL is added.

All payment flags remain false. Hosted acceptance, provider Test Mode validation, webhook/secret topology, legacy compatibility and recovery/alert ownership remain separate activation blockers. This new identity requires independent approval and separate publication authorization.

---

# EOF whitespace remediation — 2026-11-12

**GO for independent final reviewer approval. No publication is authorized by this remediation.**
Evidence link: **Pending publication**. The original review record below is preserved as historical evidence.

The only non-generated source change removes the single unnecessary trailing LF byte at apps/api/src/lib/connect-policy.ts:16. It retains the required final newline and LF throughout. No runtime token, API contract, SQL, configuration, test or dependency changed. The source/file manifests and this review/evidence metadata are regenerated within the same 25-file scope.

Original source: 704bd517fc9841fcdfc497dd6143b2057ecf6e782de9888904367c2ea9cd0999.
Original tree: b88793a4cc775f62b482ddc02488f053c63347d4 (historical; not the new expected tree).
New Git-normalized source: 512ffeee3df2711424fb96a98f2e1611d4146abc661bfd98d60ba68506103798.
The new tree is recorded in local tmp/connect-eof-remediation-20261112/git-tree-proof.json and final-verification.json. A tree hash is not embedded in its own versioned payload.

Policy SHA-256: 24a4aa34a0efea9263463d8920ab3960b2afe3936a49a205fe46e72b1086d1cb → 75306b54468f9cbd2453ca038449aaa783f972108f5f5933126a9564fefca360.

Targeted offline tests on a complete read-only source snapshot passed: 3 outer wrappers, 66 Connect policy, 17 transport and 58 Stripe safety child cases; zero failures/skips. TypeScript 5.9.3 emitted byte-identical JavaScript (SHA-256 946e1a7f8856ffcababadea6db6db799fc3267cba3f22d112f04ecf3de4fd9bc). No external provider or database calls occurred. Tests use Bun builtins plus captured workspace shared source, without another worktree node_modules or package installation.

New targeted raw snapshot: e86d0d61a8e55fddaaaec6cdda679433dc0388d585e30b2f669a63b12c72116f. The original three complete gates remain tied to original source 704bd517… and raw snapshot 393de605…; they were not rerun or relabelled as tests of the new digest. Broader frontend/browser/PostgreSQL/build/whole-project TypeScript validation is not required for this one-byte nonsemantic delta and generated manifests. Any additional code/schema/configuration change would invalidate that assessment and require relevant broader checks.

Final staged whitespace, exact 25-file scope, Git-normalized hashes, protected-worktree preservation and fresh redacted Gitleaks results are recorded in the local final-verification.json receipt. Raw logs, previous failed-run evidence and original reports remain under ignored local archives. The old staged snapshot is preserved before this correction.

Remaining gates: independent approval of the new source/tree and separate publication authorization. Payment activation remains NO-GO; all three flags remain false. SQL is still an unapplied proposal. No commit, push, PR, merge, hosted migration, provider activation or protected-worktree change is authorized.

---

# Stripe Connect Phase 2 — publication blocker remediation

Date: 2026-11-12 (Asia/Irkutsk). Branch: feature/stripe-connect-onboarding-safety.
Approved parent / unchanged HEAD: c25dfb0f8cab772537f8101be6f9de88610575b4.

**GO for independent offline re-review. NO-GO for publication or activation without separate approval.**
Evidence link: **Pending publication**. All linked artifacts below are local; no accessible public evidence URL exists.
No commit, push, merge, PR modification, deployment, hosted connection or real provider call occurred. All three activation flags remain false.

## Three scoped blockers

| Blocker | Root cause | Exact correction |
| --- | --- | --- |
| H1 residual | The claim timestamp consumed the 23-hour window even when preflight never dispatched account creation. | New explicit dispatch protocol and immutable database-owned first_dispatch_at. Transport synchronous preflight completes before a fenced restricted-role transaction commits intent; only then may POST run. A crash after intent is uncertain. Explicit never_dispatched plus null timestamp permits the initial original key/parameters even after eight days. Missing/legacy telemetry cannot prove absence. Replay uses the first intent, never resets it, and stops at 23 hours. |
| M-a | hold() could replace a prior review policy with replay after another transient failure. | Monotonic review policy in application and SQL trigger. Claim rejects review before any provider activity; hold preserves the latest stored policy; bind rejects review. Provider non-retry signals remain authoritative. No normal request can clear review, adopt an account or generate a link. |
| M-b | Raw working-tree hashes differed from Git's LF-normalized commit blobs. | Only the scoped files were normalized. Eleven original files contained CRLF; all 25 final scoped files use LF. Added one manifest verifier, explaining 24 → 25 scope. Git clean-filter OIDs independently verify SHA-256 inputs; a private index/object store proves the prospective Git tree without creating a commit or changing the real index. |

The success DTO and payment, checkout, refund, transfer, stock and M3 semantics remain unchanged. Normal newly linked operations remain terminal through their linked state; a historical linked operation already marked review now requires owner-authorized recovery before another onboarding link. No recovery override endpoint was added.

The SQL change is **proposal only**, not a numbered migration or hosted upgrade. first_dispatch_at has no vb_app UPDATE grant; the guard stamps it on the only allowed never_dispatched → possible transition and prevents resets. Historical rows must be classified legacy_unknown, never backfilled as absent from null telemetry. Existing installations need a separately reviewed additive upgrade.

## Exact source identities and scope

- Verified prior tested raw snapshot: febf11362ee3f4986e060ae7d8d05ff98e7ed021aa72d53f442ce458a32d6052.
- Inspected pre-change raw digest: 9fde535736dc2cfe34aa21752094e9558d58571bd5472d21f66811d7964a8c34; only the four known post-execution report outputs differed.
- Final tested raw snapshot: 393de605df770b0a1470baf2a510baadcfef37c8f8edc30fa3b9bbe7b2565948, captured before execution, then verified before/after every run.
- Final Git-normalized source digest: 704bd517fc9841fcdfc497dd6143b2057ecf6e782de9888904367c2ea9cd0999.
- [Complete source manifest](STRIPE_CONNECT_PHASE2_SOURCE_MANIFEST.json): every source file's SHA-256 and actual clean-filter blob OID; four generated reports excluded to avoid self-reference.
- [Exact 25-file scope and hashes](STRIPE_CONNECT_PHASE2_FILES.json): 24 entries plus self-exclusion. The verifier proves this data from Git-normalized blobs. The manifest's own SHA-256 is reported separately in the local completion response/proof receipt.
- [Full evidence and retained history](STRIPE_CONNECT_PHASE2_EVIDENCE.json): per-run hashes, changed-source hashes/classification, prior failed runs, dependencies and restrictions.

The prior 24-file implementation and all historical failed runs are preserved in ignored preflight archives and nested historical evidence. Prior reviewer probes were copied with hashes under tmp/connect-publication-blockers-review-inputs. No standalone narrative review was found there; supplied findings and actual probes define acceptance. The diagnostic snapshot a565ed… predates the verifier's future-commit correction and is not counted toward the three qualifying runs.

## Three full mandatory runs

| Suite | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Real API/adapter | 34 | 34 | 34 |
| Security/concurrency | 28 | 28 | 28 |
| Real Chrome workflows | 26 | 26 | 26 |
| Stripe PostgreSQL | 12 | 12 | 12 |
| Connect PostgreSQL | 58 | 58 | 58 |
| Backend outer tests | 644 | 644 | 644 |
| Frontend unit/contract | 74 | 74 | 74 |
| Supplemental fixture checkout browser | 15 | 15 | 15 |
| API/web/shared TypeScript | PASS | PASS | PASS |
| Production builds | 2 PASS | 2 PASS | 2 PASS |
| Mandatory skips / failures | 0 / 0 | 0 / 0 | 0 / 0 |

Backend wrappers additionally execute 66 Connect policy, 17 Connect transport and 58 Stripe safety cases; these are child checks, not additional outer tests.
Every run uses the same read-only source, disposable PostgreSQL 17.11, real migrations 0001–0007, restricted vb_app, actual HTTP API and real Chrome. The separate Connect proposal is exercised only on that enrolled disposable cluster after baseline checks. Browser mandatory paths use no mocked API responses. The 15 supplemental checkout browser checks intentionally use a fixture and are labelled separately.

Regressions include all four pre-send modes (platform 503, platform 401, connection error, local transport refusal) at 23h+1m and 8d; original key/body/hash; first-dispatch boundaries −1/0/+1ms; hard process exit after committed intent; restart; legacy/absent telemetry; concurrent requests; 400 → review → platform 503 → retry; in-flight review race; immutable dispatch/binding and provider retry prohibition. No duplicated authoritative account or changed financial state was observed.

All three clusters stopped. No deadlocks, unexplained database errors, API errors or external provider calls occurred. Expected adversarial SQL errors (negative-stock constraint, duplicate-review uniqueness, denied grants and immutable guards) are counted in evidence. Socket disconnect LOG entries arise from the deliberate hard process-exit probe; they are not concealed as clean graceful exits. Missing mandatory prerequisites intentionally fail a child test; this expected negative probe is not a skipped acceptance scenario.

Clean pnpm 10.12.1 / Node v24.21.0 installation uses the frozen lockfile, ignore-scripts, package-import-method=copy and a fresh node_modules directory wholly inside the final snapshot. Only a downloaded package cache was copied; no other worktree node_modules was used. The earlier registry download retried ECONNRESET and ultimately succeeded. An initial direct typecheck before dependencies existed exited 1 with MODULE_NOT_FOUND; it executed no compiler checks. All later clean isolated TypeScript runs passed; the setup failure remains recorded separately.

## Reproducible verification

From this isolated worktree:
~~~powershell
node scripts/verify-connect-manifests.mjs --verify
node scripts/verify-connect-manifests.mjs --prove-tree
# Receipt records a prospective Git tree and private object directory, no commit.
# Supply its GIT_OBJECT_DIRECTORY and GIT_ALTERNATE_OBJECT_DIRECTORIES:
node scripts/verify-connect-manifests.mjs --revision=<receipt-tree>
~~~
After a future owner-authorized commit of this exact scope, --revision=<approved-commit> reads actual committed blobs directly without a private object directory. The verifier requires approved ancestry and exact scope. --write-source and --write-files regenerate manifests; --verify does not modify files.

For a fresh independent gate:
~~~powershell
$env:MVP_CLEAN_DEPENDENCIES='1'
node --input-type=module -e "import{createSnapshot}from './scripts/mvp-snapshot.mjs';console.log(JSON.stringify(createSnapshot(process.cwd())))"
# Use the returned root/manifest and installed Bun path. In that snapshot:
$env:MVP_SNAPSHOT_MANIFEST='<returned manifest>'
# Repeat both commands three times; each mandatory invocation creates a fresh cluster:
node scripts/mvp-real-backend-runner.mjs '<installed bun.exe>' --phase2
node scripts/validate-checkout-offline.mjs '<installed bun.exe>' --browser
node scripts/verify-connect-manifests.mjs --source-only
~~~
Verify the raw snapshot before and after each iteration with verifySnapshot from scripts/mvp-snapshot.mjs. Exact executed commands and result/log hashes reside in the local receipt tmp/connect-three-gates-1794412909172/results.json. Local tools require the pinned native PostgreSQL release, installed Chrome, Bun, Node and pnpm; registry access is needed only for a fresh dependency installation. No provider credentials are required.

## Remaining restrictions and handoff

All 26 protected worktrees and the three historical Phase 3 evidence files are byte-identical to preflight. The seller/admin browser script has only LF normalization in this task. No product features were added.

Independent re-review and owner publication authorization are required. Activation additionally needs approved schema/grants and hosted database acceptance, platform ownership and Express-profile verification in separately authorized Stripe Test Mode, webhook/secret topology, legacy-method compatibility, shared rate budgets and named recovery/alert owners. Review/expired operations require explicit owner recovery; no replacement key/account is created automatically. This remains Test-Mode-only and is not Live Mode or production ready.

AI: OpenAI Codex; this session identifies the GPT-6 family. The exact served model identifier is unavailable.

| Milestone | Date | Status | Evidence link |
| --- | --- | --- | --- |
| H1 / M-a / M-b fixes | 2026-11-11 | Implemented offline | Pending publication |
| Three final-source gates | 2026-11-12 | PASS; awaiting independent re-review | Pending publication |
