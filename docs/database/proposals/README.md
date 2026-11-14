> Packaging candidate (2026-11-14): executable proposal inputs are inert .draft.txt artifacts. Old command examples refer only to an explicitly materialized disposable copy, never this source tree. See [safe local preparation](PACKAGING.md). Historical evidence is not new acceptance.

# Database proposals: documentation only

**Claude's R2 editing is complete (revision 3).** The current 21-table proposal and its SQL/test/reset tooling are stored as `.draft.txt` files. They remain review material, not approved migrations. Current review results and exact hashes are recorded in `../../collaboration/evidence/r2-final-review.json` and `../../collaboration/first-push-readiness-report.md`. The independent review passed 121/121 tests in the suite's own disposable PostgreSQL 16.15 cluster, and the source-only proposal guard passes.

Do not pass proposal files to pgAdmin, Supabase, the application's migration/seed commands, or CI. Their presence in this repository does not authorize any database execution. An explicitly approved local verification run may materialize reviewed drafts in a fresh temporary directory; the current test suite creates and proves its own disposable loopback PostgreSQL cluster rather than accepting an existing database address.

Current revision files are `r2/0001_init.sql.draft.txt`, `r2/0002_security.sql.draft.txt`, `r2/rollback.sql.draft.txt`, `r2/tools/reset-local-test-db.ts.draft.txt`, and `r2/tests/verify-r2.ts.draft.txt`; `r2/PLAN.md` explains the design and verification procedure. The suffix excludes them from ordinary SQL/script discovery. No plan step is permission to run a command against an existing or hosted database.

Older executable-looking `.sql` files were preserved byte-for-byte as `.sql.proposal.txt`. `archive-manifest.json` records only these historical R1/early-R2 archives and their original hashes; it is not the checksum manifest for current revision 3. Keep the superseded 17-table R2 archives distinct from the current 21-table drafts.

| Archive | Review concern |
| --- | --- |
| `voxbazaar-database-r1.sql.proposal.txt` | Destructive public-schema reset with CASCADE and a broad schema grant. Hold for separate security/database review. |
| `r2/0001_init.sql.proposal.txt` | Superseded early R2 schema, not the current 21-table draft. |
| `r2/0002_security.sql.proposal.txt` | Superseded early R2 privilege proposal. |
| `r2/rollback.sql.proposal.txt` | Superseded destructive rollback; retained for provenance, never approved for execution. |

Run `node scripts/security/check-sql-proposals.mjs` from the repository root to verify historical archive hashes, absence of active SQL or executable scripts in this directory, and absence of proposal references in package scripts, the existing API migration entry point, or workflow files. This is a local source check; it never connects to a database. The guard passes with the current `.draft.txt` packaging; it is not permission to execute a migration or reset.

The filename barrier prevents ordinary accidental discovery, not deliberate execution. A real migration needs its own reviewed implementation PR, compatibility checks, and target-specific approval. Security hardening intentionally retains certain schema/default-ACL restrictions after rollback; the previous values are recorded in the migration ledger, as described in the current plan. Preserve the drafts, archives, and original Git history. Stripe integration and hosted Supabase deployment are separate future work and are not prerequisites for publishing source to the private GitHub repository.
