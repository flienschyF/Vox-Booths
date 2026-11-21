# Revision 10 (local, 2026-11-16): L-1 policy fix, inert 0012a draft, 0012b gates, SQL guard correction, test-window handoff

**Status.** Local preparation under the owner decisions of 2026-11-16 09:41.
- **Not pushed.** Revision 8 stays frozen (tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`) until the owner approves the closure of its test window.
- Revision 10 sits on the revision 9 proposal plus the handoff documents (tree `47c9739dce960df4a73854e80cf0704fc40f7dd7`).
- Not authorized and not done: manifest promotion, hosted migration or grant, 0011 cutover, mailer activation, merge, deployment, payment activation, a new Supabase project.

| Owner decision | What revision 10 contains |
| --- | --- |
| 1. RT01 / Option B: draft design and local preparation only | [`0012a_credential_verifier.sql.draft.txt`](0012a_credential_verifier.sql.draft.txt) and its reverse. They are pinned in a **separate** list (`executor/candidates-0012a-draft.json`), not in `candidates.json` or the manifest. Tests: [`run-tests-0012a.sh`](run-tests-0012a.sh.draft.txt), 31 PASS. Analysis: [`OPTION_B_0012A.md`](OPTION_B_0012A.md), which covers credential security, API impact, privileges, negative tests, rollback and B1–B10. **RT01 / R10 stays HIGH / OPEN** |
| 2. 0012b: prerequisites only | [`OPTION_B_0012B_GATES.md`](OPTION_B_0012B_GATES.md): prerequisites, recovery, credential impact, failure handling, acceptance gates. **No 0012b SQL** |
| 3. L-1: next controlled revision | SQL policy v4 in `apps/api/db/migration-sql-policy.ts` (statement shapes for `ALTER TABLE`, `CREATE TABLE/INDEX/TRIGGER`, `GRANT`, `ALTER DEFAULT PRIVILEGES`). 32 regression cases in `apps/api/test/migration-policy.test.ts` (12 accepted, 20 refused); 121 pass. All earlier guards are kept. Repository migrations 0001–0007 and candidates 0008–0011 still pass |
| 4. Test-window handoff | [`handoff/TEST_WINDOW_CLOSURE.md`](handoff/TEST_WINDOW_CLOSURE.md): hashes, review results, R8 → R9 compatibility, non-disruption, publishing sequence |
| Timeline | [`DEVELOPMENT_TIMELINE.md`](DEVELOPMENT_TIMELINE.md): tool and model, status, trees, evidence locations |

## Additions after the owner decision of 10:01

| Owner item | What changed (no SQL executed) |
| --- | --- |
| 1. 0012a draft-only | §0 of OPTION_B_0012A.md: the local PG16 runs are kept as historical evidence, verified in [`EXECUTION_RECORD_0012A.md`](EXECUTION_RECORD_0012A.md). Leftover disposable clusters and sockets were deleted. No further execution |
| 2. B9 | 0011 → 0012 kept |
| 3. L-1 acceptance check | All previous constraints still enforced: the frozen revision 8 test file (89 v2/v3 cases) and the base file (31) pass unchanged against v4. A cross-check with 39 bypass variants (case, comments, quoting, `IF EXISTS`, `ONLY`, role lists, other schemas, `EXECUTE PROCEDURE`, `TEMP`) found **one** more accepted form, `GRANT ALL / CREATE ON SCHEMA voxbazaar`. The grantee could then create objects that `SECURITY DEFINER` functions resolve through their pinned `search_path`. **Now refused:** on a schema only `USAGE` may be granted. 23 of the variants were added as negative controls → **144 pass** |
| 4a. SQL guard | [`handoff/SQL_GUARD_CORRECTION.md`](handoff/SQL_GUARD_CORRECTION.md): failing since AUD-01 r1 (executable tooling in the proposals folder). Corrected **without changing the guard**: 182 tooling files packaged as `.draft.txt` (repository convention), run only from a temporary copy; byte-identical round trip. Guard: exit 1 → exit 0 |
| 4b. PostgreSQL 17.11 | [`handoff/PG17_VALIDATION.md`](handoff/PG17_VALIDATION.md): prepared, not run (not authorized; 17.11 not installable here). Static review: no expected difference |
| 4c. Secrets scan | not run: Gitleaks not available here. Pending; the command is in the readiness report |
| 4d. Labels | "independent review" → **AI cross-session review** in every current document, the policy and its tests |
| 5. Readiness | [`handoff/READINESS_REPORT.md`](handoff/READINESS_REPORT.md) |

The 339 / 31 PASS runs (09:52–09:54) used policy v4 **before** the schema-grant rule was added. The rule only refuses migration text; all repository migrations and candidates still pass the offline `--check`, and the database objects are unaffected.

## Policy v4 (L-1), exactly

| Statement | Accepted | Refused (new) |
| --- | --- | --- |
| `ALTER TABLE [ONLY] <voxbazaar or unqualified>` | each comma part starts with `ADD …`, `VALIDATE CONSTRAINT`, or `ENABLE ROW LEVEL SECURITY` | `ENABLE ALWAYS/REPLICA TRIGGER`, `NO FORCE ROW LEVEL SECURITY`, `SET SCHEMA`, `INHERIT`, `RENAME`, `SET (…)`, `ALTER COLUMN …`, any other schema |
| `CREATE TABLE / [UNIQUE] INDEX / [CONSTRAINT] TRIGGER` | target table in `voxbazaar` (or unqualified); trigger function in `voxbazaar` | other schemas |
| `GRANT` | object privileges on `voxbazaar` objects to named roles; on the schema only `USAGE` | `WITH GRANT OPTION`, `ON ALL … IN SCHEMA`, `TO PUBLIC`, other schemas, `CREATE`/`ALL` on a schema |
| `ALTER DEFAULT PRIVILEGES` | `REVOKE` only | `GRANT` |

`ALTER COLUMN … SET/DROP DEFAULT | NOT NULL` was in the proposal of R8_FINAL_REVIEW.md, but it is **not** accepted in v4. No migration uses it, and it can be added with its own regression case when one does. REVOKE stays broad: it only removes privileges.

## Changed files against tree `47c9739d…`

| File | Change |
| --- | --- |
| `apps/api/db/migration-sql-policy.ts` | policy v4 shapes |
| `apps/api/test/migration-policy.test.ts` | 32 cases |
| `executor/apply-candidates.ts` | `VBX_CANDIDATES` selects another `candidates*.json` in the folder. The default is unchanged |
| `privileges/verify-staff-functions.sql` | four 0012a signatures on the reviewed list. The output at 0008–0011 is unchanged (same pins, same counts) |
| new | 0012a draft and reverse, `candidates-0012a-draft.json`, `run-tests-0012a.sh`, `spike/credential-tool.ts`, `baseline-0012a.txt`, `diff-0011-to-0012a.txt`, `reviewed-functions-0012a.txt`, the documents above |
| unchanged | every candidate 0008–0011 (SHA-256 as in revision 9), their baselines and pins |

## Evidence

- `run-tests.sh`: **339 PASS, 0 FAIL** (as revision 9).
- `run-tests-0012a.sh`: **31 PASS, 0 FAIL**.
- Policy unit tests: **121 pass**.

Full output in [`TEST_RESULTS.md`](TEST_RESULTS.md). All runs used new local PostgreSQL 16 clusters, deleted afterwards. PG17 is not available locally, so the PG17 gate remains the owner's / backend's run (RISK_REGISTER.md PG17).
