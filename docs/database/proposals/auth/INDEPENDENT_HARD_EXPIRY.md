> Historical hard-expiry receipt for tree 081d311cf4ecb884d2bc66078a428c6805152891. The separate [packaging candidate](../PACKAGING.md) adds inert inputs and safe preparation; original guard-failure and test results below remain historical.

# Independent mailer hard-expiry alternative

2026-11-14. **Pending publication.** Local proposal and disposable tests only. This is independently prepared on Revision 8, not the Database Team's unavailable Revision 9 artifact. No byte identity with its reported tree, patch or candidate hashes is claimed. PR #62 remains unchanged.

## Identity and scope

Base commit: `0c2fc049abab53fd283b45e7e2e97760b5528639`.
Base tree: `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`.
Alternative 0009 SHA-256: `d44a048ae8cfa936b9de3eaaf3e4e6c78119e40ed30ac4193bf5ed9bce9916d5`.

Only the candidate 0009 SQL changes. Candidates 0008, 0010 and 0011, all reverse drafts, maintained migrations and manifests, and application runtime code are unchanged. The three privilege receipts change only the source MD5 of three worker functions; permission expectations are unchanged. The candidate executor SHA pin follows the new SQL. The historical Revision 8 test evidence remains historical; it is not acceptance evidence for this alternative.

## Correction

Revision 8 authenticated the current claim generation but did not require a live lease in completion/failure callbacks. It also excluded attempts >=5 from reclamation without terminating a lost final claim until link expiry.

Both callbacks now lock the outbox row first, then update only when the row is pending, the current claim hash matches, and `claimed_at > clock_timestamp() - interval '5 minutes'`. Equality is expired. The separate lock acquisition is intentional: a lock wait without a row-version change must not carry a pre-wait time decision across the boundary. `clock_timestamp()` prevents a long transaction from extending a lease through transaction-start `now()`.

The next claim sweep locks expired final attempts with `FOR UPDATE SKIP LOCKED`, marks them dead exactly once, clears payload and claim material, and records an internal audit event explicitly saying the delivery outcome is uncertain. Active fifth attempts can still acknowledge. Attempts never exceed five. Expiry and new claim times also use the database wall clock.

Function signatures, SECURITY DEFINER ownership, pinned search paths, role grants, generation hashes and provider contract are preserved. `fail_outbox` remains void: rejected stale/expired failure callbacks are silent no-ops. Completion remains boolean.

## Delivery semantics and risks

Database acknowledgement is not provider delivery. A provider may accept a message before a worker loses its response or lease. Hard expiry correctly refuses its late acknowledgement, but reclamation can then send again. Workers must reuse the stable mail ID as provider idempotency identity where supported; claim tokens are lease fences, not provider idempotency keys. The test uses a synthetic idempotent provider only, and proves no real provider guarantee.

An expired fifth attempt is terminal **uncertain delivery**, not proof of non-delivery or delivery. No automatic sixth send is allowed. Operator review and provider evidence are needed for ambiguity. Do not automatically create a new reset message to evade the retry bound. A user can request a new reset subject to the existing request policy; that does not prove the previous mail was absent. The cleanup sweep must continue running for terminalization; stopped workers leave pending rows until a later sweep. No mail worker is activated here.

Workers must budget sends comfortably inside five minutes, avoid starting sends near expiry, bound provider timeouts, and never log tokens or raw provider errors. A stale in-flight send cannot be canceled or made exactly-once by this database change. SQL audit/static terminal-error redaction is tested; production worker logging and provider idempotency retention are not verified.

The database wall clock is authoritative. Large backward clock adjustments can extend perceived leases; production time synchronization and operational monitoring remain prerequisites. Callback row locks also require the existing bounded worker statement/lock timeouts. Cleanup is a claim sweep, not an autonomous timer.

## Reproducible focused validation

Use a fresh dependency installation from the frozen lock, without provider credentials or .env files. This Windows test requires the repository-pinned PostgreSQL 17.11-5 binaries in the maintained user-local tools location; it verifies every binary hash before launch. It creates its own random loopback port and new cluster, verifies server/data-directory identity before mutation, applies maintained 0001-0007 and candidate 0008-0010 through the maintained migration executor, and uses restricted `vb_mailer` / `vb_app` clients. Owner access is used only for synthetic fixtures and deterministic lease positioning. 0011 is hash/policy checked but not applied; no canary or mail delivery is asserted.

From repository root:

```powershell
bun --no-env-file test ./apps/api/test/independent-mailer-expiry.test.ts
node node_modules/typescript/bin/tsc --noEmit -p apps/api/tsconfig.json
```

From `apps/api`:

```powershell
bun --no-env-file run test:offline
bun --no-env-file test/independent-mailer-expiry.integration.ts --run-local
```

The integration command prints its unique disposable evidence directory and stops its own cluster. The callback/row-lock tests wait on actual PostgreSQL lock state and database expiry, not arbitrary sleeps masking failures. A known RT01 diagnostic is recorded separately as FAIL and is never represented as security acceptance. The command's exit code covers mandatory mailer cases/setup; readers must inspect `diagnostics` as well.

Latest results: 20 mailer PostgreSQL cases PASS; 4 focused source/pin tests PASS; 664 backend offline tests PASS; API TypeScript PASS. Zero skips in these executed suites. No full API/browser, actual provider, hosted acceptance or worker logging validation is inherited. See `INDEPENDENT_HARD_EXPIRY_EVIDENCE.json` for the sanitized receipt and earlier failed attempts.

## Publication blocker and ownership

`node scripts/security/check-sql-proposals.mjs` fails on both the exact untouched Revision 8 archive and this candidate, with an identical list of existing executable proposal files (including `auth/run-tests.sh`, `auth/executor/apply-candidates.ts`, and SQL probes). The guard requires documentation-only archives. The candidate SQL passes the maintained migration SQL policy, but that does **not** override the failing repository guard. The guard has not been altered, bypassed or removed. **Draft publication is blocked** under the owner's mandatory-security-test rule. Resolving the inherited archive/guard policy belongs to the database/release owners; obtain a reviewed disposition or compliant base before publication, then rerun the guard. No scope expansion is proposed here.

RT01 still allows `vb_app` to read a password hash and attest it to `issue_verified_login` without independently verified authentication. The separate diagnostic reproduces this failure on PostgreSQL 17. The original backend R10 assertion/candidate is preserved, not edited or rerun by this database-only alternative. Option B / 0012 remains unimplemented and unapproved. The three backend alignment areas remain: one-call MFA staff login, seller verification/review adapters, and staff provisioning/enrollment adapters. None is resolved by mailer expiry.

Database ownership of numbering, deployment order, privilege collection, mailer credentials/canary and final migration promotion remains with PR #62's team. This local alternative does not authorize any of those steps. Payment safety, payment monitoring and Connect activation flags remain false.

## Rollback and decision

No maintained migration or hosted state changed. Discarding this isolated proposal leaves existing sources untouched. If adopted later, any rollback needs database-team review: restoring Revision 8 callback bodies reopens hard-expiry acceptance; terminalized rows have already lost payload/claim secrets and cannot be safely reconstructed or replayed. A rollback must preserve uncertain terminal outcomes and must not resend automatically. Existing reverse drafts are unchanged and are not operational rollback authorization.

**GO for independent local review of the hard-expiry alternative. NO-GO for publication while the SQL guard fails. Integration, migration promotion, mailer/payment activation and deployment remain NO-GO.**
