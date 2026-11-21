# Revision 10 correction: `claim_outbox` batch limit (PG17.11 scope 1, L23)

**Status:** local draft. Prepared while the PG17.11 result waits for the owner. Not pushed, not run on PostgreSQL 17.11 yet. Revision 10 stays unpushed until scope 1 passes in full.

## 1. Finding

PG17.11 scope 1 (2026-11-19, operator Maxwel, WSL2, Unix socket only, port 55471, tree `589e5d43…`) returned 338 PASS and 1 FAIL.

- **L23** (two mail workers claim at the same time) failed with `dup=0 n1=6 n2=0`.
- The first worker called `claim_outbox(2)` and received 6 mails. The second worker received none.
- No mail was claimed twice, so this is not a security issue. The batch limit, however, did not hold.
- On PG16.15 the same test gives `2 + 2`.
- Evidence (private store): `pg17-scope1.txt` SHA-256 `48a01deb…d9ab`, `pg17-scope1-server.log` SHA-256 `984c5cef…a011`.

## 2. Cause (likely; PG17 diagnosis pending owner approval)

In 0009, `claim_outbox` selected the mails with `UPDATE … WHERE m.id IN (SELECT … ORDER BY … LIMIT n FOR UPDATE SKIP LOCKED)`.

- The `LIMIT` applies to each execution of the subquery, not to the statement.
- If the planner picks a plan that runs the subquery again, rows that this statement has already updated are skipped on the next run, and the next ones are locked. The statement then claims more than `n` mails.
- On PG16 the planner keeps a hash semi join (the subquery runs once). PG17.11 evidently ran it more than once.

This explanation has not yet been confirmed with `EXPLAIN` on PG17.11. The fix below does not depend on it, because it removes the subquery from the join altogether.

## 3. Change

| File | Change |
| --- | --- |
| `0009_session_lineage_auth_hardening.sql.draft.txt` | `WHERE m.id = ANY (ARRAY(SELECT … LIMIT n FOR UPDATE SKIP LOCKED))`. `ARRAY(…)` is an InitPlan, so it runs exactly once, whatever join plan the planner chooses. Comment added. No other function changed. |
| `run-tests.sh.draft.txt` | L23 now also requires each worker to receive at most 2 mails. New case **L23b**: one worker, at least 2 mails queued, `claim_outbox(1)` claims exactly 1 (rolled back, so later cases are unaffected). |
| `executor/candidates.json`, `executor/candidates-0012a-draft.json`, `README.md` | 0009 SHA-256 `a17e402f…0493` → `c749423a7962ccc1e628c01cd0d95952c389d7031bcd32e508e1fddcbb47dc00` |
| `privileges/baseline-0009.txt`, `-0010`, `-0011`, `-0012a` | only the `src-md5` of `claim_outbox(integer)` changes (`ba2fb71b…` → `77b20d1b…`). Grants, owners, `SECURITY DEFINER` and `search_path` are unchanged |

The 0009 reverse draft is unchanged (it drops the function by signature).

## 4. Local results (PostgreSQL 16.15, disposable cluster, Unix socket only)

| Suite | Before | After |
| --- | --- | --- |
| `run-tests.sh` (scope 1) | 339 PASS | **340 PASS, 0 FAIL** (339 unchanged + L23b) |
| `run-tests-0012a.sh` | 31 PASS | **31 PASS** |
| SQL policy tests | 144 pass | 144 pass |
| SQL guard `check-sql-proposals.mjs` (unchanged) | exit 0 | exit 0 |

PG16 cannot show the original failure. **Acceptance is the PG17.11 scope 1 run on the corrected tree**, the same procedure as 2026-11-19.

## 5. Owner decisions needed

1. **Diagnosis run** on a new disposable PG17.11 cluster: `EXPLAIN` of the old and new `claim_outbox` query, and L23 repeated. This is optional, since the fix does not depend on it.
2. **Where the fix goes:**
   - as this Revision 10 correction, then PG17.11 scope 1 again before the push (recommended); or
   - in Revision 11.
