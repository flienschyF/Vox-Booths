# AI cross-session review of revision 5, and how revision 6 answers it

Date: 2026-11-14. Owner decision: "GO for AI cross-session review" of SQL policy v2, candidates 0008–0011, the privilege collector, the staff-function verifier and the rollback procedures.

**Who reviewed.** A separate AI reviewer, given only the repository and a disposable PostgreSQL 16 cluster. It had not written or seen the work and was told to verify claims, not trust them. It is **not** a human security review. The owner may still want one before production.

**How the findings were handled.**
- Every finding marked REPRODUCED was re-checked by the database team before any fix (for example, all eight F4 policy bypasses were confirmed with the repository's `assertMigrationPolicy`).
- Each fix has a regression test that fails without it.

**Result after revision 6:**
- `run-tests.sh`: **320 PASS, 0 FAIL**.
- `bun run test:offline`: **664 pass, 0 fail**.

| Id | Severity | Finding (short) | Status in revision 6 | Evidence |
| --- | --- | --- | --- | --- |
| F1 | High | `vb_app` could replace a seller's verification data after staff approval; the guard watched only `status` | **Fixed.** New `submit_verification` (refuses once verified). `review_shop` approves only the submission whose digest the reviewer saw (`VBX_STALE` otherwise). 0010 revokes every direct UPDATE on `verifications`; the trigger refuses any non-owner update | W19, W22, W23, P12, P14 |
| F2 | High | The privilege collector missed grant options, grantees outside `vb_*`, disabled triggers, policies, changed bodies, role settings, parameter ACLs, publications | **Fixed.** Collector revision 6 covers all of them, plus types, foreign servers and wrappers, event triggers, large objects and grantors. A rolled-back negative control applies one change of each kind; all nine must show in the diff | PV-neg, PV0007–PV0011 |
| F3 | Medium | The verifier's text check could be fooled (comment, swallowing EXCEPTION, DECLARE side effect, overload, any permission string) | **Fixed.** The source of every reviewed function is pinned by md5 (`reviewed-functions-<stage>.txt`). Signatures are matched exactly. The expected permission is listed per function. Comments are stripped. EXCEPTION handlers and DECLARE calls are refused. The negative control covers all five tricks | SF0008–SF0011, SF-neg |
| F4 | Medium | Policy v2 accepted `ALTER ROUTINE … SET`; pre-existing gaps: quoted `"set_config"`, `query_to_xml`, top-level `SET ROLE`/`RESET`/`set_config`, `MERGE … DELETE`, `ALTER TABLE … DISABLE TRIGGER` | **Fixed (policy v3).** Top-level statements are now an **allow-list** (CREATE TABLE/INDEX/TRIGGER/FUNCTION, ALTER TABLE, ALTER DEFAULT PRIVILEGES, object GRANT/REVOKE, INSERT, UPDATE, SELECT). Callable names are refused even when quoted. Bodies refuse DDL and privilege statements. In a body, SET must follow `UPDATE name [alias]` directly. All 0001–0007 migrations still pass. **Correction (second review, L-1):** v3 still accepted several `ALTER TABLE` and `GRANT` forms; closed by policy v4 in revision 10 (REVISION_10.md) | `migration-policy.test.ts`: 31 new v3 cases, 89 in total |
| F5 | Medium | PG17 adds `MAINTAIN` to an owner's default privileges, so PG16 baselines would not match Supabase | **Mitigated.** The collector no longer prints an owner's own implicit privileges (ownership is printed instead). **Open:** no PG17 binary is available in the sandbox; run the collector on a PG17 replica before any hosted comparison | RISK_REGISTER.md PG17 |
| F6 | Medium | A staff session outlived logout of the login session it came from | **Fixed (0009).** A staff session now belongs to one login session and ends with it (logout, sign-out everywhere, reset, disable, theft detection, cap). The 0008 two-argument sign-in is closed to `vb_app` | X27, X28 |
| F7 | Low–Medium | After one lockout, every single wrong code locked the second factor again | **Fixed.** An expired lock starts a new count. Locking someone out now also needs a live login session of that staff member, so their password | X29 |
| F8 | Low | Two Super Admins demoting each other could deadlock (10 of 20 synchronised pairs) | **Fixed.** Every staff-administration function locks all Super Admin rows in id order before the target | L02 (10 unstaggered rounds, 0 deadlocks), L01 |
| F9 | Low | `logout_all_sessions` and `revoke_all_login_sessions` locked sessions in different orders | **Fixed.** Every multi-session revocation locks the user's live sessions in id order first | code; L20–L22 unchanged |
| F10 | Low | A sign-in checked against the old password could still get a session just after a reset | **Fixed.** `issue_verified_login(user_id, password_hash)` (revision 7 name, same as the backend's) issues a session only if the hash is still the one the API verified; otherwise no row | K26 |
| F11 | Low | A worker whose lease expired could still complete or fail a mail that another worker had taken over | **Fixed.** Each claim returns a claim token; only the current lease's token is accepted. Delivery is documented as at least once | E21, E11–E14 |
| F12 | Low | The candidate executor relied on "Unix socket" only; `vb_mailer`'s attributes were not checked | **Fixed.** The executor now requires the disposable enrollment marker for `VB_DISPOSABLE_TOKEN` (bound to the cluster's system identifier). The 0009 precheck refuses a `vb_mailer` with any extra attribute or membership | M-2, M03 |
| F13 | Info | `payout_accounts` and `audit_log` writes are also privilege-relevant | **Tracked:** AUD-01b phase 2 (audit provenance) and the payments track (payout accounts) | `../aud-01/phase2/PLAN.md` |
| F14 | Info | The 0008 header overstated that `vb_app` never sees the TOTP secret | **Corrected:** the header now states the limit (the secret and enrollment links pass through the API once) | 0008 header |
| F15 | Info | Emails were normalised only by convention | **Fixed.** `users_email_normalized` CHECK in 0008; the precheck refuses if any existing row would violate it | M02 (applies over today's data) |

**Documentation claims corrected:**
- the policy's refusal list in `IMPLEMENTATION_PLAN.md`;
- "the verifier proves" in `README.md` and `privileges/README.md`, now stated with the pins and the negative control;
- the outbox wording in `MAILER_CONTRACT.md` (at-least-once delivery, claim tokens, normalised email).

**Checked and found sound by the reviewer** (unchanged):
- no PL/pgSQL name ambiguity;
- reset tokens never reach `vb_app`;
- the reset rate limit is serialised;
- the reset revokes sessions atomically;
- lineage, reuse detection and the session cap;
- TOTP replay protection;
- `staff_actor` expiry and re-checks;
- the 0010 column revocations;
- `PUBLIC` has EXECUTE on nothing;
- the reverse drafts' latest-only guards and exact restoration.
