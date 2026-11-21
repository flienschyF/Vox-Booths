# Database team deliverables, 16 Nov 2026 (on top of frozen revision 8)

These are new documents only. No candidate SQL, contract, test or allow-list of revision 8 (tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`) is changed, and no 0012 was drafted or run.

| Owner task | Document |
| --- | --- |
| 1. Final review of revision 8 (candidates 0008–0011, permission boundaries, rollback, API contract, after the staff MFA results) | [R8_FINAL_REVIEW.md](R8_FINAL_REVIEW.md) |
| 2. RT01 / Option B: implementation analysis (Argon2id verifier, `vb_app` privileges, credential-migration risks, API impact) | [OPTION_B_IMPLEMENTATION_ANALYSIS.md](OPTION_B_IMPLEMENTATION_ANALYSIS.md) |
| 3. Validation of the 0011 reset contract (grant, precheck, canary, lease fencing, rollback; revision 8 refuses before 0011) | [RESET_0011_VALIDATION.md](RESET_0011_VALIDATION.md) |
| Test-window closure package (owner decision 2026-11-16 item 4, revision 10) | [TEST_WINDOW_CLOSURE.md](TEST_WINDOW_CLOSURE.md) |
| Readiness report (owner decision 2026-11-16 10:01) | [READINESS_REPORT.md](READINESS_REPORT.md), [SQL_GUARD_CORRECTION.md](SQL_GUARD_CORRECTION.md), [PG17_VALIDATION.md](PG17_VALIDATION.md), [../EXECUTION_RECORD_0012A.md](../EXECUTION_RECORD_0012A.md) |
| 4. Backend handoff: one final contract for `review_shop`, `submit_verification`, `create_staff_user`, `open_staff_session` | [BACKEND_HANDOFF_CONTRACT.md](BACKEND_HANDOFF_CONTRACT.md), with [contract-probes.sql](contract-probes.sql.draft.txt) and its [result](contract-probes-result-r8.txt) |
