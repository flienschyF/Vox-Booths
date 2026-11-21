# Revision 8: final database review (after the latest staff MFA results)

Date: 2026-11-16. Target: the **frozen** revision 8 tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`. It was not modified; the review worked on copies.

## 1. Evidence

| Check | Result |
| --- | --- |
| Fresh re-run of `run-tests.sh` on the unchanged tree (new PostgreSQL 16 cluster) | **334 PASS, 0 FAIL** (the worktree stayed clean: allow-lists and pins equal) |
| Second AI cross-session review (an AI reviewer that did not write the code; it ran the suite itself, 334 PASS) | **no Critical, High or Medium finding**; one Low (L-1 below); RT01 residual confirmed as documented |
| Handoff contract error paths, as `vb_app` | all 20 documented outcomes produced ([`contract-probes-result-r8.txt`](contract-probes-result-r8.txt)) |
| 0011 refusal before the cutover | exact errors confirmed ([`RESET_0011_VALIDATION.md`](RESET_0011_VALIDATION.md) §1) |

## 2. Staff MFA and staff sessions (owner priority 1)

Confirmed by the reviewer (R = reproduced) and by the suite:

| Property | Status |
| --- | --- |
| Staff power needs a live staff session opened with a current TOTP; `vb_app` cannot read `staff_mfa` | ✅ R (`permission denied for table staff_mfa`) |
| The staff session is bound to one login session: a token from login L1 is not accepted with login L2 (`staff_token_bound = f`) | ✅ R |
| Logout, sign-out everywhere, password change, disable, theft detection and the session cap end the bound staff session | ✅ (X28, K24, K27, K29) |
| TOTP replay refused (`last_step`); lockout after 5 failures for 15 min; an expired lock restarts the count | ✅ R (X29) |
| The two-argument `open_staff_session` is not executable by `vb_app` | ✅ R (X27) |
| Every staff function derives its actor from the staff session first; sources equal the reviewed pins; the negative control catches 5 tricks | ✅ (SF0008–SF0011, SF-neg) |
| No deadlock in staff administration (fixed lock order) | ✅ (L01, L02) |
| Operator functions (`bootstrap_super_admin`, `operator_issue_staff_enrollment`) not executable by `vb_app` | ✅ R |

## 3. Permission boundaries, rollback, API contract

- **Permission boundaries after 0010 / 0011.** `vb_app` is denied:
  - `staff_mfa`, `staff_sessions`, `login_sessions`, `mail_outbox`;
  - the privileged `users` columns;
  - direct `refresh_tokens` writes;
  - every direct verification change.

  `PUBLIC` has EXECUTE on no `voxbazaar` function. Reproduced by the reviewer; machine-checked by PV0010 / PV0011 and the collector negative control.
- **Rollback.** RB00–RB04 pass: latest-only guards; reversing 0011 → 0008 restores the exact schema and privileges; the executor re-applies cleanly.
- **API contract.** [`BACKEND_HANDOFF_CONTRACT.md`](BACKEND_HANDOFF_CONTRACT.md) for the four integration functions. [`../CONTRACTS.md`](../CONTRACTS.md) for the rest.

## 4. Findings

| Id | Severity | Finding | Status |
| --- | --- | --- | --- |
| **L-1** | Low | SQL policy v3 allow-lists `ALTER TABLE` as a whole and only bans `DISABLE` / `OWNER`. It still **accepts**:<br>• `ALTER TABLE … ENABLE ALWAYS TRIGGER`, `NO FORCE ROW LEVEL SECURITY`, `SET SCHEMA`, `INHERIT`<br>• `GRANT … ON ALL TABLES IN SCHEMA`<br>• `GRANT … WITH GRANT OPTION`<br>• `CREATE TRIGGER` on a table outside `voxbazaar`<br>Confirmed by the database team on the frozen tree. REVIEW_FINDINGS.md F4 therefore overstated "fixed" for the `ALTER TABLE` class. | **Open, documented.** Bounded: only the trusted migration role runs migrations, the policy is not a sandbox (its own header says so), and any resulting over-grant would fail the per-stage privilege allow-lists (PV). **Proposed fix** for the next revision, after the test window and owner approval:<br>• allow only `ALTER TABLE … ADD [COLUMN \| CONSTRAINT]`, `ALTER COLUMN … SET/DROP DEFAULT \| NOT NULL`, `VALIDATE CONSTRAINT`, `ENABLE ROW LEVEL SECURITY`<br>• refuse `ALL TABLES`, `GRANT OPTION` and non-`voxbazaar` targets of `CREATE TRIGGER` / `CREATE INDEX`<br>• add regression cases for each |
| RT01 | (High, known) | `vb_app` can read any account's hash and mint a buyer or seller session (reproduced again). No staff power without TOTP | open by design (Option C); see [`OPTION_B_IMPLEMENTATION_ANALYSIS.md`](OPTION_B_IMPLEMENTATION_ANALYSIS.md) |
| Mailer hard expiry | (Medium, known) | revision 8 accepts an ack from an expired, unreclaimed lease | fixed in the **revision 9 proposal** (not pushed; waiting for the test window to close) |

**Earlier fixes F1–F15:** re-verified as holding (F1, F6, F7, F8/F9, F10, F11, F12, F14, F15 explicitly), except the F4 overstatement above.

## 5. Recommendation

Revision 8 is sound **for continued integration testing**:
- no new blocking defect;
- one Low policy gap to fix in the next revision;
- RT01 and the mailer hard expiry tracked as before.

GO/NO-GO is unchanged ([`../GO_NO_GO.md`](../GO_NO_GO.md)). **NO-GO** for promotion, hosted steps and integration until:
- the backend adapters are in and the PG17 gate is re-run;
- the RT01 decision is made;
- policy v3 is accepted, with the L-1 fix;
- the AUD-01b P1 items are done;
- written approvals are given.
