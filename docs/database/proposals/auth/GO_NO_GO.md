# GO/NO-GO recommendation and remaining owner decisions (revision 7, 2026-11-14)

This is the database team's recommendation, backed by the evidence below. Decisions remain the owner's. Nothing here authorizes a hosted migration, a manifest promotion, a merge, a deployment or Stripe activation.

## 0. Revision 9 proposal (prepared, not pushed)

- **What it does:** mailer hard lease expiry. `complete_outbox` / `fail_outbox` require both the current claim token and an unexpired lease. No signature or grant change.
- **Status:** prepared locally after the owner's decision. It is pushed only once the revision 8 test window is formally closed.
- **Tests:** `run-tests.sh` 339 PASS / 0 FAIL on PG16.
- **Details:** [REVISION_9.md](REVISION_9.md).
- **The sections below describe revision 8 (frozen).**

## 1. Evidence

| Gate | Result | Where |
| --- | --- | --- |
| Integrated suite on a disposable PostgreSQL 16 cluster: real executor, prechecks, stages A/B/C, negative controls, concurrency (including mailer fencing L24–L28), full rollback round trip | **334 PASS, 0 FAIL** (revision 8) | TEST_RESULTS.md |
| API offline suite, including SQL policy v3 (89 cases) and the candidate pin/policy test | **664 pass, 0 fail** | `apps/api` `bun run test:offline` |
| AI cross-session review of revision 5 | 15 findings: 12 fixed with regression tests; F14 corrected in the documentation; F13 moved to AUD-01b phase 2 and the payments track; F5 (PG17) mitigated, its PG17 run still open | REVIEW_FINDINGS.md |
| Privilege allow-lists per stage, and after each rollback | equal (PV0007–PV0011); the collector negative control catches all 9 blind spots | `privileges/` |
| Staff actions derive the actor from an MFA-bound staff session | verifier clean at every stage, sources equal reviewed pins; negative control catches all 5 tricks | SF0008–SF0011, SF-neg |
| Remaining direct staff writes (AUD-01b) | **8 of 8 probes still succeed** at state 0011 (expected: phase 2 not built) | `../aud-01/phase2/probes-result-0011.txt` |
| Backend alignment of 0009 with PR #64–#66 | **done on the database side**: one session model; the backend's function names kept (revision 8 adds `session_for_refresh`). Remaining backend work: the one-call staff sign-in, plus the seller and staff adapters. Cross-checked against PR #67 | BACKEND_COMPATIBILITY.md |
| Backend test of revision 5 on PG17 (PR #67) | 8 PASS / 2 FAIL: MAILER_STALE_ACK_ACCEPTED (fixed since revision 6, concurrency-tested in revision 7) and RT01 (open by design; needs Option B) | PR #67; MAILER_CONTRACT.md §3 |
| PostgreSQL 17 (Supabase's version) | **not run by the database team** (no PG17 binary in the sandbox). The backend's PR #67 environment runs PG17.11; re-running its R1–R14 against revision 7 is the next gate | RISK_REGISTER.md PG17 |

## 2. Recommendation

| Decision | Recommendation | Why |
| --- | --- | --- |
| Continue local, disposable-only work: 0009 alignment, AUD-01b phase 2 contracts and drafts | **GO** | no external effect; the plan and tests are in place |
| Backend builds the API release and the mail worker **in a branch**, against CONTRACTS.md, tested together with the candidates on a disposable cluster | **GO** (after B1 alignment) | the contracts are stable apart from the 0009 alignment |
| Promote 0008–0011 into `apps/api/db/migrations/manifest.json` | **NO-GO** | needs: the backend's R1–R14 re-run against revision 7 on PG17 (re-pinned fixture); owner acceptance of policy v3; an AI cross-session re-review of revisions 6 and 7 |
| Any hosted Supabase migration | **NO-GO** | the promotion gate above, plus the hosted executor and TEMP approvals (B8) and the logging settings L1/L2 (B7) |
| Integration / public deployment | **NO-GO** | RT01 open (B6); AUD-01b P1 items (platform fee, product moderation, audit provenance) open; payments PAY1 open; RT01 and AUD-01b are both marked "before final security acceptance" |

**Shortest path to promotion GO:**
1. ~~B1 export → compatibility matrix and 0009 alignment~~ (revision 7).
2. The backend re-pins its fixture to revision 7 and re-runs R1–R14 on PG17. Expected: everything passes except RT01.
3. An AI cross-session re-review of the revision 6 and 7 changes.
4. Owner accepts policy v3.
5. Written approval for the final manifest commit.

## 3. Owner decisions still needed

1. **Policy v3.** Accept the stricter repository migration policy (top-level statement allow-list, quoted-name bans, no DDL in function bodies). It applies to every future migration, not only these.
2. **Human review.** Is an independent *human* security review required before production? This round was an AI cross-session review, not independent human verification (RISK_REGISTER.md HUM).
3. **PG17 environment.** Approve a disposable PostgreSQL 17 environment (for example a CI job or a local container) for the PG17 gate. The sandbox cannot install one: network installs are blocked.
4. **AUD-01b priorities** (`../aud-01/phase2/PLAN.md` §5):
   - P1 = platform fee, product moderation, audit provenance, before final security acceptance;
   - refunds designed with payments;
   - the seller `draft`/`published` versus moderation `removed` rule.
5. **RT01 / Option B.** Must RT01 be closed before production? If yes, approve drafting 0012 with Bun's native async Argon2 (OPTION_B_SPIKE.md §6). Nothing is drafted until then.
6. **Verified seller data.** After F1, verified identity data can no longer be changed by the seller. Who may reopen it: Support or Moderator through a future staff function, or a new submission only after staff reject it?
7. **Payments track (PAY1).** Who owns closing the direct `orders.payment` and `payout_accounts` writes? It is tied to Stripe activation, which stays unauthorized.
8. Unchanged from earlier rounds:
   - logging settings L1/L2 (`log_parameter_max_length`, `auto_explain.log_parameter_max_length` to 0);
   - the hosted TEMP exception;
   - the hosted executor approval.

## Revision 10 (2026-11-16, local, not pushed)

Unchanged: **NO-GO** for integration, deployment, promotion and any hosted step. RT01 / R10 stays **HIGH / OPEN**.

- L-1 is closed by SQL policy v4.
- 0012a exists only as an inert draft with local tests.
- 0012b is not drafted; its gates are in OPTION_B_0012B_GATES.md.
- The revision 9 mailer hard expiry must be verified on PG17 before any 0011 cutover approval.
- The revision 8 test window stays open until the owner closes it (handoff/TEST_WINDOW_CLOSURE.md).

Update 10:01: the SQL guard is corrected; the PG17.11 run is prepared but not run (not authorized); the automated secrets scan is pending. Readiness: handoff/READINESS_REPORT.md. The window stays open.
