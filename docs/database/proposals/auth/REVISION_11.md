# Revision 11 (local draft)

**Status:** local draft under the owner's approval of 2026-11-19 ("Revision 11: approved as local drafts only … No push until I approve"). Built on top of the Revision 10 correction (`REVISION_10_CORRECTION.md`). Nothing is pushed or hosted. PG17.11 has not been run on this tree yet.

## 1. Contents

| Item | Files | What it does |
| --- | --- | --- |
| **Connect journal** (owner item 3, PR #60) | `../connect/0012_connect_account_operations.sql.draft.txt` and `.down` | PR #60's `CONNECT_ONBOARDING_OPERATIONS.sql.draft.txt` turned into a candidate. Two changes only: the trigger functions pin `search_path = pg_catalog, voxbazaar, pg_temp` (the source omitted `pg_temp`, which SQL policy v4 rejects), and `$fn$` quoting. The reverse refuses while any Connect operation is recorded. |
| **N1 / M5**: counter and lock | `0013_staff_mfa_lock_and_row_validation.sql.draft.txt` §1 | new `staff_mfa_confirm_v2(token, code)`: the fifth wrong code locks the enrollment for 15 minutes and writes an audit row, as `open_staff_session` does. While locked, no code is evaluated. The count commits with the call, so the API must call it in autocommit. A fresh enrollment (operator or `reset_staff_mfa`) clears it. |
| **N2**: `user_id` | same | returns `(confirmed boolean, user_id text)`; `user_id` is NULL whenever `confirmed` is false. |
| Old function | same | vb_app loses EXECUTE on the 0008 `staff_mfa_confirm` (it has no counter, so it would bypass the lock). Neither main `4fa8e72` nor backend PR #70 calls it; only test fixtures do. |
| **R2 S5** | same §2 | BEFORE INSERT OR UPDATE trigger on `users`. It raises `22023 VBX_INVALID: account row rejected (<rule>)` with no DETAIL before any CHECK or NOT NULL constraint fires, so "Failing row contains (… password_hash …)" never reaches the client or the server log. The constraints stay as the last line. |
| **R2 S3** | `apps/api/db/bootstrap/roles.sql`; `R11_OPERATOR_ROLE_TIMEOUTS.sql.draft.txt` | vb_app: `statement_timeout` 3s (was 30s), `lock_timeout` 3s (was 5s), `idle_in_transaction_session_timeout` 10s (new). These are role settings, not a migration. The operator file applies them to an already-bootstrapped cluster (hosted needs approval). |
| Tests | `run-tests-r11.sh.draft.txt`, `executor/candidates-r11-draft.json`, `privileges/baseline-0012.txt`, `-0013`, `reviewed-functions-0012.txt`, `-0013`, `verify-staff-functions.sql` (v2 on the reviewed list) | 0001–0011, then 0012–0013 through the repository executor, cases, both reverses, re-apply. |
| Baselines 0007–0011, 0012a | `privileges/baseline-*.txt` | only the `role-setting vb_app` line changes (S3). This was the acceptance criterion in the R2 plan. |

## 2. Local results (PostgreSQL 16.15, disposable cluster, Unix socket only)

| Suite | Result |
| --- | --- |
| `run-tests.sh` (scope 1, 0001–0011 and rollback to 0008) | 340 PASS, 0 FAIL |
| `run-tests-0012a.sh` | 31 PASS, 0 FAIL |
| `run-tests-r11.sh` | **50 PASS, 0 FAIL**: T01–T04 (S3), C00–C11 (Connect, including every `connect-store.ts ready()` condition), M00–M08 (v2), V01–V07 (S5), R11-RB01–RB06 (reverses and re-apply) |
| SQL policy tests | 144 pass |
| SQL guard `check-sql-proposals.mjs` (unchanged) | exit 0 |

Acceptance is the same PG17.11 procedure as scope 1, extended to `run-tests-r11.sh`.

## 3. Points for the owner

1. **Numbers.** The executor requires contiguous ids, so 0012 cannot stay free. This draft uses 0012 = Connect and 0013 = Revision 11; the Option B drafts would take the next free numbers.
2. **Lock length.** 15 minutes, as for staff sign-in. Within the 72-hour link that still allows up to 1,440 attempts (about 0.4 % chance of guessing a code). Stricter option: the fifth wrong code ends the link, so a new link is needed. This is a one-line change.
3. **3-second limits.** Equal `statement_timeout` and `lock_timeout` mean a lock wait ends as "statement timeout" (T02). A lower `lock_timeout` (for example 2 s) would report lock waits separately. Any vb_app job longer than 3 s must use `SET LOCAL`. The payment monitor already does; the backend should confirm that nothing else does. Whether Supavisor passes role settings is shown only on Supabase.
4. **Backend changes before 0013 goes live:** call `staff_mfa_confirm_v2` in autocommit; map `VBX_INVALID` (22023) to 422; map the timeouts (57014 / 55P03) to 503.
5. **PR #60 real-database test** needs loopback TCP. Owner decision requested (Unix socket only so far).

## 4. Addendum (owner 2026-11-21): L23 regression test with a forced plan

**PG17.11 runs (operator Maxwel, WSL2, Unix socket only, disposable clusters):**
- Run 1 (2026-11-19), tree `589e5d43…`: 338 PASS, 1 FAIL (L23 `dup=0 n1=6 n2=0`).
- Run 2 (2026-11-20):
  - corrected Revision 10 (`6b77653c…`): 340 PASS, 0 FAIL;
  - Revision 11 (`ed40e420…`): 340 PASS, plus R11 50 PASS.
- Diagnosis: the run 1 failure did **not** reproduce in 11 attempts on the old version. Its plan put the subquery under a HashAggregate on the outer side, executed once.

**New case L23c** (`run-tests.sh`) forces the plan that re-executes the subquery: `enable_hashagg`, `enable_hashjoin`, `enable_mergejoin`, `enable_material` and `enable_sort` off. This yields a Nested Loop Semi Join with the `LIMIT … SKIP LOCKED` subquery on the inner side.

The case runs in one rolled-back transaction:
1. The queued mails are set aside, and 4 synthetic mails are queued.
2. The old 0009 statement claims **4** for a limit of 2. Each rescan skips the rows the statement has already updated and locks the next ones.
3. The fixed `claim_outbox(2)` claims exactly **2**, because `ARRAY(SELECT …)` is an InitPlan, executed once.

This reproduces the run 1 symptom on PostgreSQL 16.15 as well. So the failure is a question of plan choice, not of version.

How many extra mails the old form claims depends on the physical row order. In run 1 (fresh rows, in id order) it took all 6, which matches `n1=6`.

**Local result (PG16.15):** scope 1 **341 PASS**, 0 FAIL (340 + L23c). Acceptance: PG17.11 scope 1 on the new tree.
