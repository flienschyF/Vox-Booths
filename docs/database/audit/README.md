# Database audit and readiness pack (2026-11-12)

Review of the existing `voxbazaar` schema (migrations 0001–0007). Nothing here changes a migration or any hosted database.

| Deliverable | File |
| --- | --- |
| ERD | [ERD.md](ERD.md) |
| Data dictionary | [DATA_DICTIONARY.md](DATA_DICTIONARY.md) |
| Audit and gap report (schema, Supabase compatibility, security, Stripe Connect) | [AUDIT_AND_GAP_REPORT.md](AUDIT_AND_GAP_REPORT.md) |
| Migration and rollback plan | [MIGRATION_AND_ROLLBACK_PLAN.md](MIGRATION_AND_ROLLBACK_PLAN.md) |
| SQL validation and test evidence | [VALIDATION_EVIDENCE.md](VALIDATION_EVIDENCE.md) |
| Validation probes | [validation/](validation/) (`00_fixture.sql`, `S01`–`S17`, `I01`–`I18`, `C01_last_unit_race.sh`, `C02_checkout_deadlock.sh`) |
| Reverse draft for 0007 | [../rollback/0007_financial_integrity.down.sql.draft.txt](../rollback/0007_financial_integrity.down.sql.draft.txt) |
| Demo seed | `apps/api/db/demo-orders.ts` (orders) + `apps/api/db/seed.ts` (writes them); test `apps/api/test/demo-orders.test.ts` |

## Tools

| Script | Purpose | Touches |
| --- | --- | --- |
| `tools/lib/disposable-guard.sh` | Sourced by every writing script: refuses anything but an enrolled throwaway cluster | — |
| `tools/build-local-replica.sh [last_id]` | Enroll an empty local cluster, then build the schema exactly like `apply-hosted.ts` | local only |
| `tools/run-validation.sh` | Run the 35 probes and check each expected result | local only |
| `tools/test-rollback-0007.sh` | Guard checks, then apply → reverse → re-apply 0007 and compare fingerprints | local only, empty cluster |
| `tools/test-disposable-guard.sh` | Shows the guard refuses remote, default-port, unenrolled and wrong-token targets | local only |
| `tools/fingerprint.sql` | Per-section MD5 of the schema definition (read-only) | any; on Supabase only with approval |
| `tools/catalog.sql` + `tools/gen_docs.py` | Regenerate the ERD and data dictionary from a database | read-only |
| `tools/seed-digest.sql` | Content digest of the demo seed, to prove two seeds are identical | read-only |
| `tools/seed-timeline.sql` | 13 timeline consistency checks on the demo seed | read-only |

Every shell script that writes sources `tools/lib/disposable-guard.sh`: it needs a local socket or loopback `PGHOST`, a non-default `PGPORT`, the local `supabase_admin` superuser, no Supabase platform schemas, and the cluster marker that only `build-local-replica.sh` writes on a pristine cluster, bound to `VB_DISPOSABLE_TOKEN` and the cluster's system identifier. To regenerate the docs after a schema change:

```bash
psql -d postgres -U supabase_admin -At -f docs/database/audit/tools/catalog.sql > /tmp/catalog.json
python3 docs/database/audit/tools/gen_docs.py /tmp/catalog.json docs/database/audit
```

## Demo data

`bun db/seed.ts --apply --credentials-file=<private path>` (from `apps/api`) seeds a **new local disposable database** only. The existing guard is unchanged: it refuses unless `NODE_ENV=test`, `LOCAL_DISPOSABLE_TEST=true`, the enrolled Windows PostgreSQL 16 target on `[::1]:55432`, `DISPOSABLE_DATABASE_EVIDENCE`, `DISPOSABLE_DATABASE_NAME` and `LOCAL_DATABASE_WRITE_APPROVAL=seed:<name>` all match. It never runs against Supabase.

What it creates, all synthetic (`@example.test`):

- Accounts: Buyer A, Buyer B, one seller per shop (8), Moderator, Support, Super Admin. Random passwords go only to the private credentials file.
- Catalog: 4 categories, 8 approved shops with verification and payout rows, 30 products (unchanged fixtures).
- Orders (new): 6 orders / 8 shop orders, one guest checkout, covering `awaiting_shipment`, `shipped`, `delivered`, `preparing_pickup`, `ready_for_pickup`, `picked_up`, `cancelled` (seller cancel, full refund, stock restored), `refunded` (full admin refund) and a partial refund. Payment provider `none` (test mode, no Stripe). Status changes carry the actor through `vbx.actor`, so `order_status_history` shows who did what.

Amounts, statuses and ids are fixed; access keys and password hashes are random. Timeline: accounts, shops and verifications start at the first catalog date, products keep their fixture dates, and all demo order events happen at the seed transaction time (the moment the database records them; `vb_app` cannot backdate status history). `tools/seed-digest.sql` prints the same lines for any two seeds of the same commit, and `tools/seed-timeline.sql` reports 0 violations.
