# Migration deployment and rollback plan

Date: 2026-11-12 · Scope: versioned migrations in `apps/api/db/migrations` (0001–0007 today, future 0008+).
This plan describes the existing process and the rollback options. It authorizes nothing: every hosted step still needs the owner's written approval on GitHub.

## 1. Current state

| Item | Value |
| --- | --- |
| Migrations on `main` | 0001–0007, SHA-256 pinned in `manifest.json` |
| Supabase Development | 0001–0007 applied 2026-11-09 (executor result `APPLIED`, `historyMatchesManifest: true`); owner decision 2026-11-10: leave in place, no rollback, no further changes |
| Schema drift | None. A local build from `main` has the same 10-section fingerprint as Supabase Development ([evidence](VALIDATION_EVIDENCE.md)) |
| Production | Does not exist yet |
| Legacy files | `db/schema.sql` and `migrations/20261102_payment_safety.sql` are preserved sources only (`database-preparation.test.ts`); never applied |

## 2. Validation of 0001–0007

| Check | Result | Where |
| --- | --- | --- |
| Files match `manifest.json` SHA-256 | pass | `build-local-replica.sh` refuses on mismatch |
| Clean apply 0001–0007 in order, one transaction each, as `vb_migrator` → `SET LOCAL ROLE vb_owner` | pass | local PG16; earlier PG17 runs in `docs/POSTGRESQL_17_COMPATIBILITY_RESULTS.md` |
| Result equals Supabase Development | pass (10/10 sections) | [AUDIT_AND_GAP_REPORT.md §4](AUDIT_AND_GAP_REPORT.md#4-supabase-compatibility) |
| Runtime privileges and integrity rules behave as designed | 32/32 probes | [VALIDATION_EVIDENCE.md §2](VALIDATION_EVIDENCE.md) |
| 0007 can be reversed and re-applied exactly; the reverse draft refuses a wrong login, a tampered checksum, a held migration lock and drifted objects | pass (R01–R03, R10–R15) | [VALIDATION_EVIDENCE.md §4](VALIDATION_EVIDENCE.md) |
| Rerun is a no-op; stale checksum refused; failing DDL rolls back with its history row | pass (earlier runs) | `docs/POSTGRESQL_16_ISOLATED_TEST_RESULTS.md`, `docs/POSTGRESQL_17_COMPATIBILITY_RESULTS.md` |

Each migration is all-or-nothing: the SQL and its `schema_migrations` row commit together, so a failure leaves the database at the previous migration.

## 3. Deployment procedure for a new migration (0008+)

1. **Write** `NNNN_name.sql`; add it to `manifest.json` with its SHA-256. Additive changes only unless a destructive change is approved separately. For a non-empty table: avoid long locks (`lock_timeout` is 5 s), add a `CHECK … NOT VALID` then `VALIDATE CONSTRAINT`, and build indexes `CONCURRENTLY` (needs a separate executor path, since migrations run inside a transaction).
2. **Write the reverse draft** in `docs/database/rollback/NNNN_name.down.sql.draft.txt` (format below). If a step cannot be reversed without data loss, say so at the top.
3. **Test locally** on a disposable cluster (a new `initdb` cluster, enrolled by `build-local-replica.sh` with a random `VB_DISPOSABLE_TOKEN`; every other script refuses a cluster without that marker, see `tools/lib/disposable-guard.sh`):
   - `build-local-replica.sh` (all migrations), then `run-validation.sh`, `C01_last_unit_race.sh` and `C02_checkout_deadlock.sh`; add probes for the new rules.
   - Round-trip like `test-rollback-0007.sh`: fingerprint before, apply, reverse, fingerprint equal to before, re-apply, fingerprint equal to after.
   - If the migration validates existing data (like 0007's `validate_existing_financials`), test it against the demo seed as well as an empty schema.
4. **Pull request** with the migration, reverse draft, new probes and the evidence output. CI must be green. Owner review; no self-merge.
5. **Offline plan:** on a clean `main` that equals `origin/main`, run `bun --no-env-file db/migrate-hosted.ts --dry-run --target-review-file <private file>`. It contacts no database and prints the `reviewDigest`.
6. **Approval:** the owner approves that exact digest **in a GitHub comment**. A chat message is not approval. The trust policy (ADMIN/TEMP, development only) expires 2026-12-06T13:47:30Z; after that a new policy approval is needed before step 7.
7. **Apply:** `bun --no-env-file db/apply-hosted.ts --apply --confirm-reviewed-migrations --target-review-file <file> --review-digest <approved digest> --evidence-file <private file>`. The executor re-derives the plan, refuses if the digest differs, checks identity and privileges on the same session, takes the advisory lock and applies only the missing migrations.
8. **Verify read-only:** fingerprint on Supabase must equal the local build of the same commit; Advisor check; evidence stored outside Git.
9. **Record** the result on the PR or issue (exit code, digest, fingerprint match). No credentials or project reference in Git or chat.

Never run migration SQL through the Supabase SQL editor or `psql` directly: that skips checksum, history and lock protections.

## 4. Rollback strategy

Order of preference:

| Option | When | How | Data impact |
| --- | --- | --- | --- |
| **A. Roll back the application, keep the schema** | The new code misbehaves, the schema is fine | Redeploy the previous API version. Migrations are designed so the older API still works on the newer schema (additive changes). | None |
| **B. Forward fix** (default) | A rule is wrong or too strict | New migration `NNNN+1` that corrects it, through the full procedure in §3 | None |
| **C. Reverse script** | A migration must be removed quickly and B is too slow; or before production, to keep history tidy | Run the reviewed `*.down.sql.draft.txt` as `vb_migrator`, after a written owner approval on GitHub that names the file and its SHA-256 | Removes rules only; must never delete application rows |
| **D. Recreate the environment** | Development only, empty or synthetic data | New Supabase project or reset of the disposable database, then the normal procedure | All data in that environment |
| **E. Provider backup restore** | Production with real data, catastrophic damage | Supabase backup / point-in-time recovery, depending on the plan in use (confirm what the project's plan includes before production) | Loses writes after the restore point |

Rules for option C:

- The draft lives in `docs/database/rollback/` with the `.sql.draft.txt` extension so no tool loads it as a migration.
- It runs in one transaction under `SET LOCAL ROLE vb_owner` with the executor's timeouts and checks, before dropping anything:
  - **login:** `session_user = vb_migrator`;
  - **lock:** `pg_try_advisory_xact_lock(198616, 3001)`, the executor's migration lock key (`migration-driver.ts`), held until commit, refusing at once if a migrator is running;
  - **checksums:** `schema_migrations` equals the manifest exactly up to and including its migration (ids, names, SHA-256), with nothing after it;
  - **objects:** the objects it drops exist with the reviewed definitions (function source hashes, constraint and trigger names).
- It deletes exactly its own `schema_migrations` row (matched by id, name and SHA-256). After it, history is again a valid prefix of the manifest, so the normal executor can re-apply the migration later.
- It does not compare against the files on disk: the operator checks the draft's own SHA-256 against the value named in the approval, and the draft carries the manifest values.
- It must pass the local round-trip test before review.
- On Supabase it is a hosted write: same approval rule as a migration, operator runs it, evidence recorded.

Available reverse drafts:

| Migration | Reverse draft | Tested | Notes |
| --- | --- | --- | --- |
| 0007 financial integrity | [`0007_financial_integrity.down.sql.draft.txt`](../rollback/0007_financial_integrity.down.sql.draft.txt) | yes, R01–R03 and guard tests R10–R15 | Drops 0007 triggers, functions and checks; keeps all rows |
| 0006 order items | not written | — | Would drop `order_items` (derived data, rebuildable from `vendor_orders.items`). Prefer forward fix. |
| 0005 status integrity | not written | — | Drops `order_status_history` (audit data). Do not reverse once real orders exist. |
| 0001–0004 | not written | — | Baseline and privileges: option D in development, never in production |

The owner decision of 2026-11-10 stands: no rollback of Supabase Development. The 0007 draft exists so the team has a tested option for future migrations, not as a plan to use it now.

## 5. After an uncertain result

If the executor loses its connection or exits without a clear result, do not retry. Inspect `voxbazaar.schema_migrations` read-only (with approval), compare with the manifest, and record what was found. A committed migration shows its history row; an uncommitted one left nothing. Then rerun the normal procedure, which applies only what is missing.
