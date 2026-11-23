# Authentication Revision 5 / API compatibility handoff

2026-11-14. Draft coordination and one narrow API error fix. Integration, hosted migration, deployment and payment activation **NO-GO**. Model: `gpt-6.1-sol`; reasoning setting not exposed. No Option B implementation, mail worker, new dependency or migration number.

## Reviewed source

Live GitHub heads independently matched the owner's values: [#62](https://github.com/flienschyF/VoxBazaar/pull/62) `8c054c5383dff5e76594020c822ec931e2f647b0`; [#64](https://github.com/flienschyF/VoxBazaar/pull/64) `31463d9e5f40aaa958725821811e92bcb6ccd285`; [#65](https://github.com/flienschyF/VoxBazaar/pull/65) `929597120b51b43bea49de0cc27e34fc935d5d54`; [#66](https://github.com/flienschyF/VoxBazaar/pull/66) `75eff89aad25c3638bcdf3f4387a472d36340976`. This follow-up is based on #66, tree `bf7a89a817e7ae6f1350c964a909d2404ac9b118`. All fetches, modifications and tests used a new disposable clone; protected source and previous evidence were untouched.

The database team's B1 handoff can use these actual accessible PR/commit URLs. The session amendment is in [#64's proposal](https://github.com/flienschyF/VoxBazaar/blob/31463d9e5f40aaa958725821811e92bcb6ccd285/docs/database/proposals/session-revocation/SESSION_REVOCATION.sql.draft.txt). It must be reconciled into DB-owned 0009, not applied alongside Revision 5 as another migration.

## Exact incompatibility matrix

| Boundary | Current #66 API | #62 Revision 5 | Decision / owner |
|---|---|---|---|
| Login/register/seller registration | `issue_verified_login(user_id, observed_password_hash)` | `issue_login_session(user_id)` only | BLOCKED. Do not replace the observed-hash fence with UID-only issuance. Backend + DB must preserve reset/login serialization while addressing RT01 through the separately approved design. |
| JWT validation | `auth_session_active(sub,sid)` returns boolean, then user lookup | `validate_access_session(sid,user_id)` returns 0/1 identity row | Names, argument order and return shapes differ. Preserve live per-request sid validation; no cached or user-only fallback. |
| Refresh response | `rotate_login_session(token)`, then `session_for_refresh(token)` | Rotation returns `user_id,session_id,refresh_token`; no `session_for_refresh` | Rotation name aligns, response assembly does not. The extra helper is required by current API startup/runtime. |
| Staff binding | `bind_staff_login(refresh,staff_token)` and `staff_token_bound(user,sid,staff_token)` | Neither function nor equivalent family binding exists | BLOCKED. Preserve one live MFA-authorized staff identity bound to its login family. A generic staff token alone cannot replace this boundary. |
| Logout | `logout_session(token)` plus bound-family staff revocation in amendment | Canonical logout revokes login lineage; ordinary logout does not explicitly revoke `staff_sessions` | Need unified staff/session lineage and logout contract. `logout_all_sessions` has broader staff revocation but is not a drop-in single-device logout. |
| Disable/re-enable | Amendment also fences observed credentials and resets; API calls `set_user_status` after bound-staff check | Same status signature; trigger revokes login and staff sessions; re-enable does not revive | DB17 probe passes disable/re-enable revocation. Bound-staff helper remains missing. Do not infer full API compatibility from function name alone. |
| Seller application | `become_seller(user_id,shop_id)` and returns existing session | Same function signature / identity rows | Shape broadly compatible; new-account path still needs `issue_verified_login`. UID-only seller transition remains in RT01/design privilege review. |
| Seller approval | Direct updates of `shops.status/status_reason/featured`, verification status | 0010 revokes those writes; `review_shop(staff_token,shop,status,reason,featured)` provided | BLOCKED. Route needs an authorized API adapter after staff binding is settled; do not restore revoked writes. |
| Staff creation/promotion | Direct INSERT/UPDATE of protected `users` columns | 0010 revokes them; `create_staff_user` and `set_staff_role` exist | BLOCKED. Enrollment delivery, live MFA actor and existing-account promotion behavior require joint acceptance. |
| Reset requests | Hard unavailable 503, no lookup/token/outbox; no client method | No EXECUTE before 0011; after 0011 DB-generated outbox | Compatible while disabled; no automatic reopening after migration or health guess. |
| Reset confirmation | Still calls `complete_password_reset` | EXECUTE revoked until 0011 | Prior code mislabeled all 42501 as INVALID_TOKEN400. This follow-up maps only SQLSTATE42501 + exact `VBX_INVALID_TOKEN` prefix to400; permission errors use existing safe AUTH_UNAVAILABLE503. No proof issuance/grants changed. |
| Startup | Refuses unless `auth_session_active` exists and selected grants are restricted | Required helper absent | Expected fail-closed startup; full R5 API integration cannot run. Do not loosen startup to bypass the mismatch. Full final function/grant readiness contract remains joint work. |
| SQL policy | #66 rejects candidate 0008 and0009 | #62 policy v2 accepts all four pinned candidates | Co-owned integration prerequisite. Do not copy only the SQL without its reviewed policy/tests. |
| Manifest | Maintained range remains0001–0007; Connect receipt fixed to #60 | Candidates0008–0011 remain proposals, separately pinned | Keep both proposals and Connect manifests unchanged. Promotion to maintained manifest requires owner/DB approval; 0012 stays reserved for Option B. |

Source references: [API authentication](https://github.com/flienschyF/VoxBazaar/blob/75eff89aad25c3638bcdf3f4387a472d36340976/apps/api/src/lib/auth.ts), [auth routes](https://github.com/flienschyF/VoxBazaar/blob/75eff89aad25c3638bcdf3f4387a472d36340976/apps/api/src/routes/auth.ts), [admin routes](https://github.com/flienschyF/VoxBazaar/blob/75eff89aad25c3638bcdf3f4387a472d36340976/apps/api/src/routes/admin.ts), [DB function contract](https://github.com/flienschyF/VoxBazaar/blob/8c054c5383dff5e76594020c822ec931e2f647b0/docs/database/proposals/auth/BACKEND_COORDINATION.md).

## PostgreSQL17 candidate evidence and new mailer blocker

A new localhost-only PostgreSQL **17.11** cluster applied maintained0001–0007 via the maintained fixture and candidates0008–0010 through Revision5's `executeMigrations` + `migrationDriver` as restricted `vb_migrator`/`vb_owner`. Native Windows used identity-checked loopback rather than the shell executor's Unix socket. This is explicitly a focused supplemental gate, not the complete303-case shell suite or hosted acceptance. The four candidate hashes and SQL policy were checked before execution. 0011 was **not applied**: its precheck correctly refused without a canary. No message was sent or represented as delivered.

Focused candidate gate: **8 PASS / 2 FAIL / 0 SKIP**. Passes cover executor idempotency, 0011 refusal, catalog proof of five missing API functions, reset EXECUTE denials, protected write denials,16 refresh contenders yielding one successor, ancestor logout sid invalidation, and disable/re-enable no revival. The two failures are unchanged RT01 arbitrary-user issuance and **MAILER_STALE_ACK_ACCEPTED**.

Mailer reproduction: worker A claims outbox id N; the disposable fixture advances its lease past expiry; worker B reclaims the same N; A calls `complete_outbox(N)` and receives true. The SQL functions take only an id, so they cannot distinguish generations. The stale acknowledgement marks the new claim sent and clears its payload. See [claim/complete/fail functions](https://github.com/flienschyF/VoxBazaar/blob/8c054c5383dff5e76594020c822ec931e2f647b0/docs/database/proposals/auth/0009_session_lineage_auth_hardening.sql.draft.txt#L331).

**DB-owned blocker before worker implementation:** return an unpredictable claim capability or generation from claim; require it for complete/fail; reject stale/expired generations atomically. Specify lost provider response behavior, provider idempotency, durable bounded retries and secret redaction. Do not implement a mail worker against the current id-only acknowledgement contract. This report proposes no signature change or numbered migration.

## Release coordination requirements

1. DB/backend reconcile the existing amendment into0009 and publish one frozen signature/return/error/grant contract, including user→session locking, observed-password fencing, staff binding and revocation, MFA actor derivation, and schema qualification. DB team keeps0008–0011 ownership.
2. Isolated mailer needs approved credentials/role, canonical recipient, token custody, fenced leases, provider ambiguity policy, durable limits, private audit and logging review. Only owner/operator-approved canary delivery plus end-to-end confirmation permits0011 cutover. A database sent marker alone does not prove mailbox delivery. Existing reset paths stay unavailable before approval.
3. RT01 remains High. R10 remains unchanged and failing. Option B0012 requires explicit architecture, dependency/runtime and DB contract approval; no passing spike substitutes for acceptance.
4. Inventory active staff, TOTP enrollment, account/hash formats and recovery ownership before cutover. Preserve TOTP through password reset. Recovery requires independently verified identity, audited authorized operators and approved contracts; no direct SQL minting or staff bypass.
5. After joint design approval, test the actual API against final candidates/grant baselines on PostgreSQL17, including reset/login and logout/staff races, tenant roles, native refresh, canary rollback and failure mapping. Only then freeze one combined tree for the final three sequential acceptance runs. Historical successful tests from other trees are not inherited.

No runtime adapter was introduced for missing functions: that would select an unapproved authentication architecture. The only runtime correction is reset-proof error classification, with unit and actual local API grant-denial probes. Raw local logs remain **Pending publication**; the adjacent sanitized evidence JSON supplies team-readable results, input identities and hashes.

## Validation of this follow-up

- Backend offline: **646 PASS / 15 PostgreSQL SKIP / 0 FAIL**. Database Revision5 offline suite: **633 PASS / 0 FAIL**. Candidate pin/policy check and SQL-proposal guard PASS.
- Frontend unit/contracts: **87 PASS / 0 FAIL / 0 SKIP**. Four workspace TypeScript checks and production web build PASS.
- Existing real API R1–R10 plus M2 on its existing pinned auth fixture: **10 PASS / 1 FAIL / 0 SKIP**. R10 remains `RT01_ARBITRARY_SQL_SESSION_MINT_NOT_CLOSED`; its source is unchanged. This is distinct from the Revision5 candidate gate above.
- New real API reset probe: **3 PASS / 0 FAIL / 0 SKIP**: invalid proof400, missing EXECUTE503, restored grant invalid proof400. Fresh API process prevents interference from the prior suite's rate budget; rate limits were not weakened. All disposable clusters stopped.
- Browser R11–R14, full303-case shell suite and final three-pass integration were **NOT RUN** on this follow-up. No prior browser PASS is inherited by this source.

Reproducible offline commands: `bun test` in `apps/api`; `bun run test:offline` in the exact Revision5 `apps/api`; `bun docs/database/proposals/auth/executor/apply-candidates.ts --check` in Revision5; `pnpm --filter @voxbazaar/web test`; `pnpm typecheck`; `pnpm --filter @voxbazaar/web build`; `node scripts/security/check-sql-proposals.mjs`.

The guarded API probe is `bun --no-env-file apps/api/test/reset-confirm-contract.ts <private-control.json>` while the disposable session fixture's **fresh** real API is running. It refuses a non-loopback target or mismatching cluster identity, mutates only its synthetic cluster's EXECUTE grant and restores it in `finally`. Never use shared/hosted controls. Full test orchestration and retained failed-run logs are hashed in the evidence JSON and remain Pending publication.
