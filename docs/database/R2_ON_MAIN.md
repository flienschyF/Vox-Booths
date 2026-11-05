# R2 on main: decision, mapping and migrations 0005-0007

Issue #3 settled how the reviewed R2 schema proposal (`docs/database/proposals/r2/`) relates to the integrated backend. The owner approved **Option A**: `main`'s database architecture is the deployment baseline, and useful R2 improvements are adapted onto it as new forward-only migrations. R2 is not deployed wholesale into `public`, and its draft files stay unchanged as reference.

## What stays the same

- The private `voxbazaar` schema and the `vb_owner` / `vb_migrator` / `vb_app` roles (`apps/api/db/bootstrap/roles.sql`).
- Checksummed, ordered, forward-only migrations applied by `db/migrate.ts` through `db/migration-plan.ts` and `db/migration-driver.ts`. 0001-0004 are unchanged.
- Every `/api/*` path and field. The API still writes and reads `vendor_orders.items`, `vendor_orders.history` and `orders.payment` exactly as before. No route code changed.
- **Row-level security stays disabled.** See [Security implications](#security-implications).

## Mapping

| R2 table | Today on `main` | Disposition |
| --- | --- | --- |
| users, refresh_tokens, categories, shops, verifications, payout_accounts, products, threads, reviews, reports, settings, audit_log | Same tables in `voxbazaar` (0001) | Reused |
| orders, vendor_orders, refunds | Same tables (0001) | Reused, with new checks in 0005 and 0007 |
| vbx_schema_migrations | `voxbazaar.schema_migrations`, kept by the runner | Reused |
| payment_events | `stripe_webhook_events` (0002) | Reused |
| payout_transfers | `seller_transfer_operations` (0002) | Reused |
| payments | `orders.payment` JSON (API contract) | Kept as JSON. 0007 checks its provider and status. |
| order_status_history | Missing | **New in 0005** |
| order_items | Missing (`vendor_orders.items` JSON) | **New in 0006**, derived from the JSON |

## Migrations

| Migration | Adds | Enforced by |
| --- | --- | --- |
| `0005_vendor_order_status_integrity.sql` | Allowed status values, and status matching delivery type (ship or pickup). Status **changes** limited to what the API does: the shared `VENDOR_ORDER_FLOW`, cancellation of an open order, and a full refund from any non-terminal or fulfilled status. An append-only `order_status_history` gets one row per insert and per status change, including carrier and tracking. | CHECK constraints; `BEFORE UPDATE OF status` trigger; `SECURITY DEFINER` history trigger |
| `0006_order_items.sql` | `order_items`, copied from each new vendor order's `items`. Every line must have whole-number `quantity`, `unitCents` and `lineCents` with `line = unit × quantity`; the product must belong to the vendor order's shop; and the lines must add up to `subtotal_cents`. A product with orders can't be deleted, matching the API's archive-instead-of-delete rule. | `SECURITY DEFINER` insert trigger; foreign keys; CHECK constraints |
| `0007_financial_integrity.sql` | Non-negative amounts; `total = items + shipping + tax`; `payout = subtotal + shipping − platform fee` (tax is never paid out); the payment JSON's provider is `none` or `stripe` and its status `requires_payment`, `paid` or `failed`. Refunds are positive and capped at what the buyer paid for that vendor order, under a row lock, and must reference the vendor order's parent order. Each order's totals must equal the sum of its vendor orders, checked at commit. | CHECK constraints; `BEFORE INSERT` refund trigger; deferred constraint trigger |

**Permissions.** `vb_app` gets `SELECT` only on the new tables. It cannot insert into, update or remove rows from either table, cannot run the trigger functions directly, and already cannot change `vendor_orders.items` (0004). All functions are owned by `vb_owner`, pin `search_path = pg_catalog, voxbazaar, pg_temp`, and grant no `EXECUTE` to `PUBLIC`.

**Existing data.** The migrations validate existing rows. 0005 records one baseline history row per existing vendor order. 0006 copies existing items with the same validation. Inconsistent data stops the migration, and the runner discards it as a whole.

**Recording who changed a status.** The history trigger reads optional transaction-local settings:

```sql
select set_config('vbx.actor', 'seller@example.com', true),
       set_config('vbx.actor_type', 'seller', true),    -- buyer, seller, staff, system or stripe
       set_config('vbx.reason', 'Cancelled by seller', true);
```

The API does not set these yet, so its changes are recorded as `unattributed`. Setting them in the API, and later making the actor mandatory as R2 intended, is follow-up work (#9 B5, #12 B8).

## Migration guard change

`db/migration-plan.ts` used to refuse any migration containing `begin`, which ruled out PL/pgSQL, the only way to write trigger functions. The guard now allows `BEGIN ... END` **only inside** a `CREATE FUNCTION` body written in `plpgsql` or `sql`. The rest of the policy is unchanged or stricter:

- `DROP`, `TRUNCATE`, `DELETE FROM`, `COMMIT`, `ROLLBACK` and `CONCURRENTLY` stay forbidden everywhere, including inside function bodies.
- Function bodies may not use dynamic `EXECUTE`.
- Dollar-quoted code outside a function definition, such as a `DO` block, is refused.
- Every `SECURITY DEFINER` function must pin `search_path = pg_catalog, voxbazaar, pg_temp`.

## Security implications

RLS stays disabled, as `main` documents. The tenant boundary is API-side authorization (sellers see only their shop; buyers see only their own orders). The database adds least-privilege grants and the integrity checks above.

- **Shared app role:** anyone holding `vb_app` credentials can read every tenant's rows, and can make any write the column grants allow. Protect the credential like a production secret. RLS could be added later as defence in depth, but only after the API sets a per-request identity.
- **Data API exposure:** the `voxbazaar` schema must never be exposed through Supabase's Data API. `anon`, `authenticated`, `service_role` and `authenticator` hold no privileges on it, which the local harness verifies.
- **New write paths:** the new `SECURITY DEFINER` functions run as `vb_owner`. They write only to `order_status_history` and `order_items`, contain no dynamic SQL, and cannot be called by `vb_app`.
- **Unattributed history:** status history is tamper-resistant against `vb_app`, but it stays `unattributed` until the API sets the actor settings.

## Testing

Run on 2026-11-06, PostgreSQL 16.15, Windows:

- **Offline API suite:** `bun run test:offline`, 382/382 passed, including 16 new tests:
  - guard policy cases;
  - the expected migration list;
  - read-only grants and pinned `search_path` for 0005-0007;
  - the transition list matches `VENDOR_ORDER_FLOW`.
- **Real PostgreSQL harness:** `apps/api/test/postgres-isolated.integration.ts`, **72 passed, 0 failed, 1 pre-existing skip**. It ran on a newly created local cluster on `[::1]:55432`, and covered:
  - role bootstrap under a non-superuser operator;
  - all seven migrations through the real runner, a no-op rerun, a checksum mismatch, a failed migration, the advisory lock and concurrent migrators;
  - the permission matrix, including 8 new denied writes;
  - real API auth, checkout, seller isolation, webhooks, refunds and transfers;
  - TLS;
  - nine new checks for 0005-0007: derived items, initial and transition history, invalid transitions, actor recording, cancellation and refund history, the refund cap including a concurrent race, inconsistent orders, items and payment shapes, and function ownership and `EXECUTE`.

  The cluster was created for the run and deleted afterwards.

The harness needs a private control file describing a freshly created cluster. Provision one as described in `docs/WINDOWS_POSTGRESQL_INTEGRATION_RESULTS.md`: `initdb` with SCRAM, listening only on `[::1]:55432`, with an isolation marker. Never point it at an existing database.

## Unresolved risks

1. **No PostgreSQL 17 test yet.** Supabase runs PostgreSQL 17, and only 16.15 was available locally.
2. **Status rules duplicated.** The transition list exists in both `packages/shared` and 0005. A test compares them, but a flow change needs a new migration in the same PR.
3. **Deferred totals check at commit.** A future flow that inserts an order's vendor orders across several transactions would be refused.
4. **History unattributed** until the API sets `vbx.actor`.
5. **Hosted behaviour unverified** for `SECURITY DEFINER` functions and constraint triggers on Supabase (#4).

## Requirements for the new Supabase development project (us-east-1)

1. The owner creates a **new, empty** project in US East (N. Virginia), dedicated to development. The legacy project stays untouched and is never a target.
2. Keep the Data API off, or never list `voxbazaar` as an exposed schema.
3. Store credentials only in the private environment folder, outside Git. Use separate `DATABASE_URL` (`vb_app`) and `MIGRATION_DATABASE_URL` (`vb_migrator`) values with strong random passwords, plus `DATABASE_SSL_CA_FILE` pointing to the Supabase root CA. The old `SUPABASE_CA_CERT_PATH` name is ignored by `main`.
4. Run the read-only preflight in `docs/SUPABASE_HOSTED_COMPATIBILITY.md` to confirm the project is empty and to record PostgreSQL version, roles, default privileges and extensions. Run it with separate approval.
5. Decide how hosted migrations are applied: an executor meeting the listed controls, or an approved manual procedure. Accept or replace the bootstrap ADMIN-grant policy.
6. Rehearse 0001-0007 locally on PostgreSQL 17 before any hosted apply.
