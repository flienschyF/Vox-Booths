# PR #47 independent-review corrections and local validation

Date: 2026-11-06 (Asia/Irkutsk). Branch: feature/3-r2-integrity-migrations. Reviewed parent: b5c0c82d4ce1a7537c8a58411667bb95849828c7.

## Corrections

1. Replaced unsafe comment stripping/regex function matching with a SQL-aware tokenizer and a deliberately narrow, fail-closed function grammar. All seven reported bypasses are negative regression cases. Nested comments, quoted values/identifiers, numeric dollar tags and unsupported/unterminated syntax are covered. SECURITY DEFINER requires the exact approved path; setting changes inside function bodies are rejected. This is not a sandbox against an authorized malicious migration author.
2. Payment predicates use IS TRUE and JSON string checks. Missing/null fields, unsupported providers/statuses, non-object values and provider none with an unpaid/failed status are rejected. Current API combinations remain valid.
3. Migration 0007 validates historical order/vendor/refund aggregates while its ALTER TABLE locks exclude concurrent writes. Parent insertion now schedules the deferred totals check, so an order cannot commit without vendor orders. Invalid populated upgrades roll back the failing migration's DDL/receipt and preserve data; earlier successful migrations remain committed. Runtime money columns/refund history remain immutable under 0004 grants.
4. Item amounts accept the full nonnegative PostgreSQL int range (quantity is positive), validate before casts, and multiply as bigint. JSON numeric types and integer format are required. Real checkout with 50 units at 20,000,000 cents successfully persisted a 1,000,000,000-cent line in local no-charge mode.

No application routes, serializers, frontend/mobile/shared code, roles, safety guards or proposal drafts changed. Added only migration-policy code, draft SQL corrections, tests, package test registration and documentation.

## Final results

| Check | Result |
| --- | --- |
| Complete offline API suite | 413 passed, 0 failed (11 files; 31 new policy cases) |
| Root test task | API 413 passed, 15 integration entries skipped by offline default; web 26 passed, 0 failed |
| Real primary PostgreSQL harness | 114 passed, 0 failed, 1 separate-suite marker |
| Fresh concurrent migrators and ACL rerun | 33 passed, 0 failed, 0 skipped |
| Real role/ADMIN postflight | 13 passed, 0 failed, 0 skipped; 1 explicit unaccepted ADMIN risk |
| Separate enrolled, seeded API suite | 13 passed, 0 failed, 0 skipped |
| Seed verification before API tests | 13 synthetic accounts, 8 shops, 30 products |
| Root TypeScript | All four packages passed |
| Production build | Next.js build passed, 41 pages generated; forced uncached build |
| Gitleaks | Complete PR changed-file corpus, built-in rules, no suppressions, zero findings |
| Migration checksums/proposal guard/whitespace | Passed |
| Historical baseline | All original 25 commit SHAs remain ancestors; no rewrite |

The separate suite's 13 executed tests are its actual Bun result, not an inference from the offline skip counter. The primary harness does not run it internally and still records that separation explicitly.

## Real database environment and boundaries

Installed PostgreSQL 16.15 and Bun 1.4.4 on Windows; no installations. Fresh private cluster on [::1]:55432, own data directory and newly generated synthetic credentials outside Git. Native system identifier, canonical paths, PID/process command, loopback listener and SQL provenance were checked before writes. Separate migration/runtime credentials were used. Full existing native enrollment and SQL connection guards passed before the separate seed workflow. All clusters created during this task were stopped; the existing host service on port 5432 (PID 33932) was unchanged. No existing application database, private configuration or hosted endpoint was used.

Clean 0001-0007 installation, checksum-verified reruns, stale receipts, DDL/history rollback, advisory locks, actual concurrent fresh migration application, runtime ACL denials, function ownership/EXECUTE restrictions, synthetic API ownership/auth, inventory races, webhook deduplication, refunds and mocked transfer coordination all passed. TLS positive CA/identity and negative trust/hostname controls passed. No Stripe/provider request was sent.

Populated 0001-0004 upgrade cases: valid order/refund preservation and item/history backfill; invalid payment shape, parent total, refund sum, parent without vendors, vendor fee and item arithmetic. Failures preserve rows, retain exactly the completed migration prefix, roll back new DDL/receipts, preserve runtime migration-history SELECT, and allow a corrected-fixture retry. Numeric cases cover zero/minimum, INT_MAX, the formerly rejected ten-digit amount, excessive quantity/unit/line values, multiplication overflow, fractional and string input.

## Iteration failures (resolved; not concealed)

The initial new policy suite exposed an unsupported Unicode-identifier form; it was added to the fail-closed lexer. Early disposable attempts stopped on Windows startup/process-wait handling and long/short TEMP path mismatches before SQL. New helper runs then exposed an IPv6 text-format assertion, accidentally identical runtime/migration test URLs, and retained client pools exhausting test connection slots. These were corrected in operator setup/test wiring and client cleanup, without weakening guards or increasing role privileges. Final results above are from the corrected files; successful API/database behavior was not inferred from failed runs.

## Checksums

Only the unpublished-draft 0006/0007 SQL definitions change. 0001-0005 remain byte-for-byte unchanged. Old draft receipts deliberately fail checksum verification; never rewrite history or relax checksums to adopt these definitions.

| ID | SHA-256 |
| --- | --- |
| 0001 | 357dbe96d9fdebbfdc15406f41083dcc5be95203c119859930adec42281a0ba8 |
| 0002 | 0367379ea9fb4be3cbec8a5f5799e60cc8e438e1307e8f60314276a5d92f2835 |
| 0003 | 40c6362c15821c593716981f5a15f37ba6a0413bec92054e9e7017007745e7dd |
| 0004 | c881c6c63068de69b7b039718433bbe72187aaa95c9e049073a4bbb334b3be96 |
| 0005 | 7ae916542ab492153cc92ff5dd2b8d3d2cea1d20672e292505be8185457f14b4 |
| 0006 | 5b4750277368343a3ff31e0acc8489e29ae14df0a06294f371841d47e767e4b7 |
| 0007 | 09a99d6aeef7523b85b154c634dcda9cd61d5bbf4dcad6fb024dfa23ee9b3834 |

## Remaining limits and policy decisions

- Local PostgreSQL 16 results do not verify PostgreSQL 17 or Supabase-managed behavior. Hosted rehearsal/preflight, executor controls, roles/default ACLs, Session Pooler and certificate identity remain separate approval gates.
- Creator ADMIN authority can regrant owner access despite SET=false/INHERIT=false. This was explicitly tested with rollback and remains NOT APPROVED as VoxBazaar policy. PUBLIC TEMP hosted policy is likewise not accepted by these tests.
- New status history remains unattributed until the API supplies transaction-local actor settings. RLS stays disabled by the approved architecture; tenant isolation remains API-enforced.
- Aggregate and backfill scans hold migration locks and have the runner's existing 60-second statement/5-second lock limits. Rehearse production-sized data and schedule approved maintenance before any future hosted application.
- This is local test-mode payment coverage, not a verified live Stripe financial lifecycle. No production-safety claim is made.

Ready for PR review when CI passes on the follow-up head. PR stays Draft; merge and hosted access require separate authorization.
