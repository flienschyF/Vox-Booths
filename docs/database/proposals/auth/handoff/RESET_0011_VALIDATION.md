# 0011 password-reset cutover: validation of the revision 8 contract

Date: 2026-11-16. Target: the **frozen revision 8** candidates (tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`).

Method:
- documents and local disposable PostgreSQL 16 only;
- **no reset grant was given to `vb_app`** outside the disposable test cluster;
- no mailer was activated;
- nothing hosted was touched.

Evidence: a fresh re-run of `run-tests.sh` on the unchanged revision 8 tree, **334 PASS, 0 FAIL** (16 Nov 2026).

## 1. Before 0011, revision 8 refuses correctly

| Check | Result (re-run) | Test |
| --- | --- | --- |
| `vb_app` calls `request_password_reset` after 0008+0009 (stage A) and after 0010 (stage B) | `ERROR: permission denied for function request_password_reset` (SQLSTATE `42501`, **no `VBX_` prefix**) | E00/A, E00/B |
| `vb_app` calls `complete_password_reset` at stages A and B | `ERROR: permission denied for function complete_password_reset` (`42501`, no `VBX_` prefix) | E19/A, E19/B |
| `vb_app` writes a reset token directly into `refresh_tokens` (today's path) after 0010 | refused: `vb_app` has no privilege on `refresh_tokens`, and 0010 ends every legacy `pr_` link at the cutover | PV0010, M06b |
| API mapping | PR #67 (`033e620`) maps `42501` **with** `VBX_INVALID_TOKEN` to 400 and any other `42501` to 503 `AUTH_UNAVAILABLE`, so a missing grant shows as "unavailable", not as an invalid link. `/password-reset` answers 503 before any database call | backend code, matrix §6 |

**Conclusion: correct.** Before 0011 no reset link can be created or used through `vb_app`, and the API answers 503.

## 2. Grant

The privilege change from `baseline-0010.txt` to `baseline-0011.txt` is exactly these four lines (verified by `diff`):
```
+ function voxbazaar.complete_password_reset(text,text) | vb_app | EXECUTE | grantor=vb_owner
+ function voxbazaar.request_password_reset(text)       | vb_app | EXECUTE | grantor=vb_owner
+ function-meta voxbazaar.migration_0011_precheck()     | invoker | … (no grant to anyone)
+ owner function | voxbazaar.migration_0011_precheck() | vb_owner
```
- No table grant.
- No grant to `PUBLIC` or `vb_mailer`.
- Nothing else changes.

## 3. Precheck (`migration_0011_precheck`)

| Condition checked | Result | Test |
| --- | --- | --- |
| 0009 objects exist | refuses with `VBX_PREREQUISITE: apply 0009 first` | executor order |
| 0010 applied (constraint `refresh_tokens_login_has_session`) | refuses otherwise | — |
| `vb_mailer` can execute `claim_outbox` | refuses otherwise | — |
| a `password_reset` mail has `sent_at` within 24 h | refuses before the canary; applies after it | M07, M08 |
| a refused precheck records nothing; re-running the executor is a no-op | yes | M07, M09 |

**Gaps found (documented; revision 8 is not changed).** Proposed for the next revision only after the owner's approval:

| Id | Gap | Risk | Proposal |
| --- | --- | --- | --- |
| G1 | the precheck verifies `claim_outbox` but not `complete_outbox` / `fail_outbox` for `vb_mailer` | low: a missing grant would make the canary itself fail | check all three |
| G2 | `sent_at` proves an **acknowledgement**, not mailbox delivery. The operator's own session (owner role) can claim and complete a mail without sending it | medium (process): the precheck can be satisfied without a real delivery | keep the **observer step** of MAILER_CONTRACT.md §6 (mailbox receipt seen by a second person) as a written gate. Optionally record `completed_by = current_user` and require `vb_mailer` |
| G3 | revision 8 accepts an acknowledgement from an expired but unreclaimed lease ("mailer hard-expiry", owner's PG17 run) | medium | **do not cut over with revision 8's mailer:** require the revision 9 hard-expiry contract before 0011 is applied anywhere |
| G4 | the 24-hour canary window does not check that the canary came from the *current* worker deployment | low | the operator runs the canary in the maintenance window itself (§6 step 2) |

## 4. Canary

| Step | Validated |
| --- | --- |
| Operator queues one reset for a named test account in an operator session | runner `canary()`; rate limit (3 per hour) applies |
| Worker (`vb_mailer`) claims it with a claim token and completes it | runner `canary()`; L23–L28 for concurrency |
| Precheck sees the delivered mail; 0011 applies | M07 → M08 |
| Re-applying after a full rollback needs a **new** canary | RB04 (the rollback drops the outbox with 0009) |

## 5. Mailer lease fencing (revision 8)

| Property | Revision 8 | Test |
| --- | --- | --- |
| A stale claim generation cannot complete or fail a newer claim | ✅ | L24, L25, L28, E21 |
| Duplicate acknowledgements with one token: exactly one wins | ✅ | L27 |
| Two workers never hold the same mail | ✅ | L23 |
| Expired but unreclaimed lease may still acknowledge | ⚠ accepted in revision 8 (L26 as written then) | fixed in the **revision 9 proposal** (hard expiry; L26 rewritten, L29–L33; 339 PASS) |

## 6. Rollback

| Item | Result |
| --- | --- |
| `0011_*.down.sql.draft.txt` refuses unless 0011 is the latest applied migration | ✅ guard (RB00 pattern) |
| It revokes exactly the two grants, drops the precheck function and removes the history row | ✅ privileges equal `baseline-0010.txt` afterwards (RB01a) |
| Effect on users | links already e-mailed stop working (the API answers 503); queued mails are still delivered or expire within 1 h. **No token is exposed**, and no data is deleted |
| Re-apply after rollback | needs a new canary within 24 h (M07 logic) |

## 7. Approval requirements before any real 0011 (unchanged and still unmet)

1. 0008–0010 promoted and applied, each with written approval.
2. The revision 9 mailer contract (G3), and a mail worker built to it.
3. The API release with the reset flag.
4. The logging review re-run.
5. The maintenance window of MAILER_CONTRACT.md §6, with an observer (G2).
6. Explicit owner approval naming the environment, the file and its SHA-256.
