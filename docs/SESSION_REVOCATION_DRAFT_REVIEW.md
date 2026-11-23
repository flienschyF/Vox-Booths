# Session Revocation — Draft / Merge Blocked

Independent revocation review: Claude Code claude-opus-5-5, 2026-11-13. Publication GO as Draft; merge/integration/deployment/payment activation NO-GO. This is not Option B implementation.

Base #60 commit a9ae1b1c3c0893c23baba1f6f5b40285f59c119d. Original reviewed auth tree bcb81384d807e3117a082cd03e0d6b0f3408a873, source digest 526b1305d2fab9f8c30390c0aec8aea6f8ccdb13d2244bd4722193d4e7dfd692. M4-only corrected tree 8e2de35d975cf90610aa6150adfa4e755cee209a restores ONLY the two Connect manifests byte-for-byte from #60. No Connect scope expansion. Final commit/tree/digest are recorded in the PR body to avoid self-referential receipts.

## Implementation and evidence

Atomic refresh rotation; immutable session lineage; consumed-ancestor family logout; sid-bound JWT checks on every authenticated request; atomic password-reset/account-disable revocation; browser Web Lock, generation fence, cross-tab sign-out and visible failed-logout retry. Accepted loading/retry harness and its 12-second timeout are preserved.

Most recent pre-publication focused run: R1–R9 PASS, R10 FAIL (RT01_ARBITRARY_SQL_SESSION_MINT_NOT_CLOSED), R11–R14 PASS; 13 PASS / 1 FAIL / 0 SKIP, overall exit 1. Real local API, PostgreSQL17.11, real 0001–0007 plus pinned proposal fixtures, restricted vb_app, actual Chrome. Sixteen refresh contenders -> one successor; three controlled browser logout races safe; ten accepted-harness repetitions. Zero deadlocks, unexplained DB errors, observed HTTP5xx, page errors or provider calls. Raw local evidence remains Pending publication, not represented as publicly accessible. The prior 27-entry evidence manifest SHA256 is recorded in the PR publication packet; private accounts/control/DB files are never published.

R10 is unchanged and mandatory. A separate passing revocation scope does NOT make the combined gate green. Source files and previous evidence are preserved outside this publication checkout.

## Independent findings and merge checklist

- [ ] M1: DB team must finalize/approve numbered 0008 staff identity, 0009 session lineage plus this unnumbered amendment, and 0010 restricted grants. API intentionally refuses startup until prerequisites exist. Maintenance authentication pause, all old workers drained, grants verified, new API started; no unsafe legacy fallback. No migration number allocated here, and no hosted execution authorized.
- [ ] M2: No isolated outbox consumer is implemented. Existing request-password-reset queues but cannot guarantee delivery. Before merge either approve/implement the fenced vb_mailer worker or provide explicit unavailable UI/API behavior; do not claim a sent email or regenerate tokens in API. DB must generate token, choose canonical recipient, isolate mailer credentials, enforce durable rate/retention bounds and clear payloads. Mailer contracts/privileges and staff recovery require approval.
- [ ] M3: AdminUsers sends status/role changes without mandatory 5–500 character reason. Reason-form adapter is a separate follow-up branch/PR; do not merge until it passes tests. Bound staff-session authorization remains mandatory.
- [x] M4: Connect FILES/SOURCE_MANIFEST restored exactly to #60. Historical receipt is checked at that revision, auth identity stays separate. Full Connect working-tree CLI remains scope-restricted and is not an auth verifier.
- [ ] RT01 High: API-trusted UID/hash-only session issuance remains possible as vb_app; R10 FAIL. Requires separately approved resolution or explicit owner interim risk acceptance, neither granted by this PR.
- [ ] Final combined/three-pass integration acceptance after mandatory dependencies and source review.

Low findings retained: missing post-rotation user null check; email in internal audit free text; startup CREATE privilege defense-in-depth; failed network logout can restore on reload until server revocation succeeds; missing-TOTP login session churn. None is silently claimed fixed. Native-device UI and exhaustive multi-account staff lock interleavings remain uncovered.

## Reproduction and security boundaries

Use scripts/validate-auth-sessions.mjs with a BEFORE-execution MVP_SNAPSHOT_MANIFEST and a NEW disposable evidence directory. It refuses env files, verifies PG release hashes and local target, runs real API/browser tests, preserves nonzero R10 result and shuts down owned services. See docs/database/proposals/session-revocation/README.md. Run scripts/validate-checkout-offline.mjs with installed Bun for backend/frontend/TypeScript; run scripts/security/check-sql-proposals.mjs for documentation-only SQL guard. Historical Connect receipt can be checked through exported verify(entries(#60_SHA)); do not regenerate Connect manifests for auth files.

Dependency order: #54 → #55 → #57 → #58 → #59 → #60 → this Draft. PR #62 is a separate database coordination dependency, not merged into this source. Proposal fixture pins its d3a676b4348459cf57999d8289956c56918afe00 draft bytes only for disposable tests. Maintained migration files/manifest unchanged. CI may skip unenrolled PostgreSQL suites; green CI is not the real restricted-role acceptance gate.

No Supabase/Stripe/Shippo connections, hosted migrations, deployment or payment activation. PAYMENT_SAFETY_ENABLED=false, PAYMENT_MONITOR_ENABLED=false, CONNECT_ONBOARDING_SAFETY_ENABLED=false. All SQL remains unapplied review material. Exact served model/reasoning configuration unavailable; no claim of applying a model recommendation.
