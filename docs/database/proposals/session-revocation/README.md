# Session revocation amendment — review proposal, no hosted execution

Pinned database coordination: PR #61 `18e47d0079ffd1db8592202bd2f81581ba085f02`; PR #62 revision 3 `d3a676b4348459cf57999d8289956c56918afe00`. PR #62 changed during implementation; its earlier `0008a/b,0009a/b` bcrypt-in-database proposal is superseded. All earlier development evidence remains historical and is not a PASS for this source.

## One migration plan

Use the database team's proposed sequence: **0008 staff identity → 0009 session lineage plus this unnumbered amendment → 0010 restricted grants → new API startup during an approved maintenance cutover**. No new `0008_auth_sessions` exists. This directory has only a `.sql.draft.txt` review amendment; neither maintained migrations 0001–0007 nor their manifest is changed. The database team must fold/review these additions into 0009 (and adjust rollback drafts) or jointly allocate a later number. No hosted step is authorized.

The amendment uses `login_sessions`, `refresh_tokens.session_id` and `replaced_by` from PR #62. It adds a staff-session binding, composite owner FK, successor FK/uniqueness, immutable family identity, and a restricted `auth_session_active(user_id,sid)` function. JWTs carry a `sid`; EVERY authenticated route checks its live database session. JWTs without a sid fail closed. A current or consumed ancestor token revokes its whole session lineage. A late HTTP response can set a cookie, but neither its JWT nor its refresh token authorizes after revocation.

The global order for ordinary authentication operations is **account row → session row → token row**, with an optional staff row last. Rotation is one transaction. Reset consumes one mail token, updates the Argon2id hash and revokes all login/staff sessions atomically. Account disable revokes all sessions through an owner trigger in the SAME transaction. Re-enabling does not resurrect them. Public `logout_all_sessions` also takes the account lock first. `staff_actor` takes its actor-account lock before the staff-session lock. The DB team's remaining multi-account staff provisioning/demotion races require joint lock-order review; the targeted suite does not claim to prove every staff administration interleaving.

## Password verification: API only

Argon2id remains in Bun. **No plaintext password is passed to SQL.** `issue_verified_login(user_id,observed_hash)` compares the hash observed before verification under the account lock, fencing reset/disable races. It is a concurrency fence, NOT a claim that arbitrary-SQL RT01 is solved: `vb_app` can read the hash. PR #62 deliberately keeps `issue_login_session(user_id)` executable. A SQL-injection adversary can still mint buyer/seller sessions. R10 retains a denial assertion and will FAIL on that path; it must not be changed to green just because the proposal acknowledges the risk. Closing RT01 needs a separately approved trusted-verification boundary (the database team's Option B assessment or another independently reviewed design). Database password verification was not approved and is not used here.

The 10-second reuse window from canonical 0009 is preserved: it never replays or returns a successor token. A consumed token is refused; sufficiently old reuse revokes the session. Retain ancestor rows through their session/refresh lifetime so logout can identify an issued successor. Retention/cleanup is an operational dependency, not an enabled worker.

## Staff, native and public contracts

Existing response envelopes and public user fields remain unchanged. Native clients still use body refresh tokens and receive rotated tokens; browser refresh cookies keep HttpOnly/SameSite/security settings. Staff login now requires `totp`; a missing/invalid code returns `STAFF_MFA_REQUIRED`/`INVALID_MFA` (401). A bound staff session enforces the proposed 8-hour/30-minute policy. Browser login has the corresponding authenticator field. Native staff login additionally returns `staffToken`. Privileged account updates use the bound `vb_staff` cookie or explicit `x-staff-token`, with a reason, through the database's trusted-actor functions.

A previously authenticated buyer applying as a seller keeps its existing session/refresh token. A newly registering seller receives a new session in the same transaction as account/shop creation. Native clients must retain their existing stored refresh token when an authenticated account-upgrade response omits a fresh token. No arbitrary-user session minting helper was introduced as a workaround.

Staff enrollment/recovery UI and the legacy staff-creation endpoint still need the full PR #62 provisioning adapter before activation. Tests use explicitly pre-enrolled synthetic staff, not a production enrollment bypass. Password reset requests go to the protected mail outbox; actual delivery requires the approved separate `vb_mailer` worker. The API never reads reset links. No email worker/provider is activated by this change.

## Browser coordination

Refresh and logout share the same Web Lock; the lock spans response parsing and token installation. Logout fences local generations before network I/O, aborts pending refresh, broadcasts cross-tab sign-out and records only a non-credential storage marker. Stale refresh/login/me results cannot set user state. Failed logout remains locally signed out, reports a retry banner, and never claims that server revocation was confirmed. Storage/BroadcastChannel/Web Locks are coordination only: database revocation remains authoritative without them.

The accepted `Your Booth` readiness assertion and its 12-second timeout are unchanged. An abandoned refresh response can still require reauthentication; no grace acceptance of spent tokens was added. R14 verifies that this case fails closed.

## Cutover and rollback

The new API's startup requires the reviewed functions and restricted `vb_app` grants; missing prerequisites stop startup. This is deliberately not an unsafe fallback to user-only JWTs. The strict preflight means the canonical rolling sequence needs a jointly approved maintenance/blue-green cutover: pause authentication, drain ALL old workers, stage the reviewed code, apply separately approved DDL/grants, verify grants, start the new workers and then resume. No such action occurs here.

Legacy JWTs/refresh credentials are invalidated at cutover; old unrelated token rows cannot be retroactively trusted as a family. Rolling back to the old API while retaining the signing secret would let it accept JWTs without checking revocation. Prefer maintenance + forward fix. If rollback is necessary, owner-controlled signing-key rotation/forced reauthentication and complete worker draining are required. Do not silently re-grant direct token/user writes or drop lineage tables while live sessions exist. PR #62 reverse scripts need amendment-aware review before use; no reverse SQL is supplied as an executable migration here.

## Validation and activation conditions

`node scripts/validate-auth-sessions.mjs <NEW-disposable-evidence-directory>` with a pre-execution `MVP_SNAPSHOT_MANIFEST` runs only R1–R14 in fresh local PostgreSQL 17.11 and actual Chrome. Its fixture uses real migrations 0001–0007, pinned PR #62 proposals, this amendment and restricted post-0010 `vb_app`. The test-only observer has SELECT only and a read-only default transaction. Synthetic accounts/TOTP secrets remain in private fixture files. Every failing group remains nonzero; later groups still execute to collect evidence.

R1 roles/MFA/tenant guards; R2 sixteen-request refresh race; R3 late result after ancestor logout; R4 logout-first/idempotency/isolation; R5 revoked access JWT; R6 rollback on failed successor insert; R7 disable/re-enable; R8 concurrent reset/all-session revocation; R9 reset/old-password-login serialization; R10 restricted grants/legacy JWT/expiry/reset-purpose plus unresolved RT01 probe; R11 same-document refresh; R12 three cross-tab logout/refresh races; R13 actual staff-MFA browser/Origin/media type; R14 abandoned navigation and accepted loading harness.

Available backend/frontend offline suites, API/web/shared TypeScript, production build, SQL proposal guard and Git whitespace/source proofs are separate checks. No previous PASS belongs to a new source identity. No three-pass final integration gate is authorized until independent review of implementation AND migration design.

Remaining blockers: RT01; independent review of this amendment and final numbering; hosted schema/role acceptance; worker/bootstrap/logging acceptance; full MFA provisioning adapters; existing final-gate fixtures must learn the approved auth schema and obtain real session-bound tokens; legacy JWT invalidation/rollback plan; unsupported-browser fallback and broader staff-operation concurrency review. Keep all payment/monitor/Connect activation flags false. No Supabase, Stripe or Shippo calls, hosted migrations, commits, pushes, PR edits or deployments are performed.