# PostgreSQL 17.11 validation pack (prepared, NOT run)

Date: 2026-11-16. Owner request (10:01): "Run or prepare equivalent validation against disposable PostgreSQL 17.11, identifying any differences from PostgreSQL 16."

## 1. Status: prepared only

| Reason it was not run | Detail |
| --- | --- |
| Authorization | the same decision says "Do not execute 0011, 0012a or 0012b" and "Any future SQL execution requires explicit environment-specific approval". The full suite applies 0008–0011, and the 0012a runner applies 0012a, so both need that approval first, even on a throwaway cluster |
| Availability | the AI workspace has PostgreSQL **16.15** only. Package downloads are disabled, so 17.11 cannot be installed here |

What *was* checked without a database: a static review of every candidate and of the test tooling for features that behave differently in 17 (§3), and the offline executor and policy checks (version independent).

## 2. Procedure for the approved run (owner or backend operator, on a disposable PostgreSQL 17.11)

Preconditions:
- written approval naming the machine, the PostgreSQL 17.11 build and the revision (tree);
- a **new, empty** cluster with no Supabase schemas, a Unix socket, and a non-default port.

```bash
# 0. fresh cluster (example; any PG 17.11 build path)
B=/usr/lib/postgresql/17/bin; R=$(mktemp -d); "$B/initdb" -D "$R" -U supabase_admin -A trust
"$B/pg_ctl" -D "$R" -o "-p 55471 -k $R -c listen_addresses=''" -l "$R/log" start
"$B/psql" -h "$R" -p 55471 -U supabase_admin -At -c 'show server_version'   # must print 17.11
# 1. materialize the tooling (handoff/SQL_GUARD_CORRECTION.md §4), then from $RUN/docs/database/proposals/auth:
PATH="$B:$PATH" PGHOST="$R" PGPORT=55471 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) bash run-tests.sh       > pg17-main.txt 2>&1
# 2. only if 0012a is also approved for this environment, on ANOTHER fresh cluster:
PATH="$B:$PATH" PGHOST="$R2" PGPORT=55472 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16) bash run-tests-0012a.sh > pg17-0012a.txt 2>&1
# 3. cleanup
"$B/pg_ctl" -D "$R" stop -m fast; rm -rf "$R" "$RUN"
```

**Rules.**
- Never set `VBX_WRITE_BASELINES` on 17. A difference in `privileges/baseline-*.txt` or `reviewed-functions-*.txt` is a **finding** to report, not something to overwrite.
- Record `server_version`, the token's cluster system identifier, the exact commands, and the cleanup, as in [`../EXECUTION_RECORD_0012A.md`](../EXECUTION_RECORD_0012A.md).

**Acceptance.** Every line of `pg17-main.txt` equals the PG16 result in [`../TEST_RESULTS.md`](../TEST_RESULTS.md) (339 PASS, 0 FAIL), apart from the informational `PERF` line. For the 0012a run: 31 PASS.

## 3. PostgreSQL 16 → 17 differences reviewed against these files

| PG17 change | Where it could matter here | Assessment |
| --- | --- | --- |
| New table privilege **MAINTAIN** and role `pg_maintain`; `acldefault('r', owner)` includes `m` | privilege collector `collect.sql` (owner rows) | handled since revision 6 (review F5): owner-implicit privileges are not printed. No candidate, repository migration or tool uses `GRANT ALL` on a table (checked), so no grantee gets an implicit `MAINTAIN`. **Expected: no PV difference** |
| Maintenance commands (VACUUM, ANALYZE, REINDEX, …) run index expressions with `search_path = pg_catalog, pg_temp` | expression indexes calling `voxbazaar` functions | none: all candidate indexes are on plain columns, with simple partial predicates. **No effect** |
| New `transaction_timeout`; changes to `EXPLAIN`, `MERGE … RETURNING`, JSON constructors (`JSON_TABLE`) | — | not used (MERGE is refused by the SQL policy) |
| Removed settings (`old_snapshot_threshold`, `db_user_namespace`), `pg_stat_bgwriter` split | collector reads `pg_db_role_setting`, `pg_parameter_acl` | the names are not used. **No effect** |
| `pgcrypto` (`hmac`, `gen_random_bytes`) | 0008 TOTP, 0012a dummy salt | same API in 17 |
| `sha256(bytea)`, `regexp_match`, `encode/decode base64`, `convert_to` | 0008, 0012a | unchanged since 11 |
| Function `prosrc` storage for `$$` bodies | pin md5s (`reviewed-functions-*.txt`) | stored verbatim in both versions. **Pins expected equal** |
| Lock and deadlock behaviour, `FOR NO KEY UPDATE`, `SKIP LOCKED` | concurrency tests L01–L33 | unchanged semantics |
| Supabase PG17 vs vanilla 17.11 | hosted differences (roles, `extensions` schema, event triggers) | out of scope of a disposable run. Covered by the owner's hosted-equivalent PG17 gate and `docs/POSTGRESQL_17_COMPATIBILITY_RESULTS.md` |

**Expected outcome:** no difference from PostgreSQL 16. This is an analysis, not evidence; the run in §2 is the evidence.

The owner's PG17 run on revision 8 already exercised 0008–0011 with 16 PASS. Its 2 FAIL were RT01 (by design) and the mailer hard expiry (fixed in revision 9). It found no version-specific failure.
