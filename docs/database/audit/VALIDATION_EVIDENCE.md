# Database validation evidence

Date: 2026-11-12 · Environment: disposable local PostgreSQL 16.15 clusters (Unix socket, trust auth, no network), built from `main` with [`tools/build-local-replica.sh`](tools/build-local-replica.sh). **No hosted database was contacted.**

How to reproduce (any machine with PostgreSQL 16 or 17 binaries, run as a non-root user):

```bash
initdb -D /tmp/vbtest -U supabase_admin -A trust
pg_ctl -D /tmp/vbtest -o "-p 55450 -k /tmp -c listen_addresses=''" -l /tmp/vbtest.log start
export PGHOST=/tmp PGPORT=55450 PGDATABASE=postgres
docs/database/audit/tools/build-local-replica.sh                 # 0001-0007, SHA-256 checked against manifest.json
psql -U vb_app -f docs/database/audit/validation/00_fixture.sql   # synthetic rows for the probes
docs/database/audit/tools/run-validation.sh                      # 32 probes
docs/database/audit/validation/C01_last_unit_race.sh             # concurrency
psql -U supabase_admin -At -f docs/database/audit/tools/fingerprint.sql
# rollback round-trip needs its own EMPTY cluster (e.g. port 55451):
docs/database/audit/tools/test-rollback-0007.sh
```

All scripts refuse to run when `PGHOST` is not a local socket or localhost.

## 1. Schema fingerprint (build from `main` = Supabase Development)

A replica built with the repository tools produces exactly the fingerprint taken read-only from Supabase Development on 2026-11-10 (all 10 sections; table in [AUDIT_AND_GAP_REPORT.md §4](AUDIT_AND_GAP_REPORT.md#4-supabase-compatibility)). It was taken again after the validation suite and is unchanged.

## 2. Permission and integrity probes (32/32 pass)

Every probe runs as `vb_app` (the runtime role the API uses) inside `BEGIN … ROLLBACK`, so it leaves no data behind. `SET CONSTRAINTS ALL IMMEDIATE` forces the deferred commit-time checks to run inside the probe. Expected outcome and reason are in the first line of each file in [`validation/`](validation/). The suite was run twice, on two separately built clusters, with identical results.

```
PASS I01 | role=vb_app | expect=ok | Valid single-shop checkout commits; order_items and history are derived
    -> committed/rolled back without error
PASS I02 | role=vb_app | expect=error (VBX_ORDER_TOTAL_MISMATCH) | Order totals must equal the sum of its vendor orders (checked at commit)
    -> ERROR:  VBX_ORDER_TOTAL_MISMATCH: order VAL-1 amounts differ from its vendor orders
PASS I03 | role=vb_app | expect=error (VBX_ORDER_TOTAL_MISMATCH) | An order without vendor orders is rejected at commit
    -> ERROR:  VBX_ORDER_TOTAL_MISMATCH: order VAL-1 amounts differ from its vendor orders
PASS I04 | role=vb_app | expect=error (VBX_SUBTOTAL_MISMATCH) | Vendor subtotal must equal its item lines
    -> ERROR:  VBX_SUBTOTAL_MISMATCH: vendor order VAL-1-1 subtotal 6000 differs from its lines 5600
PASS I05 | role=vb_app | expect=error (VBX_INVALID_ITEMS) | A line for another shop's product is rejected
    -> ERROR:  VBX_INVALID_ITEMS: vendor order VAL-1-1 line 1 is not a product of its shop
PASS I06 | role=vb_app | expect=error (vendor_order_totals_valid) | Payout must equal subtotal + shipping - fee [the 0003 check fires before the equivalent 0007 check, see AUD-04]
    -> ERROR:  new row for relation "vendor_orders" violates check constraint "vendor_order_totals_valid"
PASS I07 | role=vb_app | expect=error (orders_total_matches) | Order total must equal items + shipping + tax
    -> ERROR:  new row for relation "orders" violates check constraint "orders_total_matches"
PASS I08 | role=vb_app | expect=error (orders_payment_shape) | Payment provider "none" must be paid
    -> ERROR:  new row for relation "orders" violates check constraint "orders_payment_shape"
PASS I09 | role=vb_app | expect=error (vendor_orders_status_matches_delivery) | Status must match delivery method
    -> ERROR:  new row for relation "vendor_orders" violates check constraint "vendor_orders_status_matches_delivery"
PASS I10 | role=vb_app | expect=error (VBX_INVALID_TRANSITION) | Illegal status transition is rejected
    -> ERROR:  VBX_INVALID_TRANSITION: vendor order VAL-1-1 cannot move from awaiting_shipment to delivered
PASS I11 | role=vb_app | expect=ok | Legal transitions are recorded with the actor from vbx.* settings
    -> committed/rolled back without error
PASS I12 | role=vb_app | expect=ok | Partial refund within the paid amount is accepted
    -> committed/rolled back without error
PASS I13 | role=vb_app | expect=error (VBX_REFUND_EXCEEDS_TOTAL) | Refunds can never exceed what was paid for the vendor order
    -> ERROR:  VBX_REFUND_EXCEEDS_TOTAL: refunds for vendor order VAL-1-1 would exceed 6634 cents
PASS I14 | role=vb_app | expect=error (VBX_REFUND_ORDER_MISMATCH) | A refund must belong to the vendor order's parent order [the refunds_check_cap trigger rejects before the composite FK is evaluated]
    -> ERROR:  VBX_REFUND_ORDER_MISMATCH: refund val_r1 does not match vendor order VAL-1-1
PASS I15 | role=vb_app | expect=error (products_stock_nonnegative) | Stock can never go below zero
    -> ERROR:  new row for relation "products" violates check constraint "products_stock_nonnegative"
PASS I16 | role=vb_app | expect=error (order_items_product_id_fkey) | A sold product cannot be deleted (order lines keep it)
    -> ERROR:  update or delete on table "products" violates foreign key constraint "order_items_product_id_fkey" on table "order_items"
PASS I17 | role=vb_app | expect=error (orders_stripe_intent_unique) | One Stripe PaymentIntent maps to one order
    -> ERROR:  duplicate key value violates unique constraint "orders_stripe_intent_unique"
PASS I18 | role=vb_app | expect=error (vendor_order_one_shop) | One vendor order per shop per order
    -> ERROR:  duplicate key value violates unique constraint "vendor_order_one_shop"
PASS S01 | role=vb_app | expect=error (permission denied) | vb_app cannot create tables in voxbazaar
    -> ERROR:  permission denied for schema voxbazaar
PASS S02 | role=vb_app | expect=error (permission denied) | vb_app cannot create tables in public
    -> ERROR:  permission denied for schema public
PASS S03 | role=vb_app | expect=error (permission denied) | vb_app cannot TRUNCATE
    -> ERROR:  permission denied for table products
PASS S04 | role=vb_app | expect=error (permission denied) | vb_app cannot change order totals after insert
    -> ERROR:  permission denied for table orders
PASS S05 | role=vb_app | expect=error (permission denied) | vb_app cannot change vendor order items or payout
    -> ERROR:  permission denied for table vendor_orders
PASS S06 | role=vb_app | expect=error (permission denied) | vb_app cannot write order_items directly
    -> ERROR:  permission denied for table order_items
PASS S07 | role=vb_app | expect=error (permission denied) | vb_app cannot write status history directly
    -> ERROR:  permission denied for table order_status_history
PASS S08 | role=vb_app | expect=error (permission denied) | vb_app cannot delete orders
    -> ERROR:  permission denied for table orders
PASS S09 | role=vb_app | expect=error (permission denied) | vb_app cannot update or delete refunds
    -> ERROR:  permission denied for table refunds
PASS S10 | role=vb_app | expect=error (permission denied) | vb_app cannot alter migration history
    -> ERROR:  permission denied for table schema_migrations
PASS S11 | role=vb_app | expect=error (permission denied) | vb_app cannot rewrite the audit log
    -> ERROR:  permission denied for table audit_log
PASS S12 | role=vb_app | expect=error (permission denied) | vb_app cannot call SECURITY DEFINER internals
    -> ERROR:  permission denied for function orders_check_totals
PASS S13 | role=vb_app | expect=error (permission denied) | vb_app cannot assume vb_owner
    -> ERROR:  permission denied to set role "vb_owner"
PASS S14 | role=vb_app | expect=ok | RISK (documented): vb_app can change users.role; API must guard it
    -> committed/rolled back without error
# total=32 pass=32 fail=0
```

Probe S14 is expected to **succeed**: it documents finding AUD-01 (`vb_app` may change `users.role`). When migration 0008 revokes that privilege, flip its expectation to `error (permission denied)`.

Probes I06 and I14 report a different constraint than the most obvious one: an older 0003 check fires before the 0007 check (AUD-04), and the refund trigger rejects before the composite foreign key is evaluated. Both still reject the bad row.

## 3. Concurrency: two buyers, one unit (C01)

Two `vb_app` sessions start 0.2 s apart; each locks the product, waits 1.5 s, checks stock and decrements, exactly like `adjustStock` in `apps/api/src/lib/inventory.ts`. The control run repeats the race without `FOR UPDATE`.

```
C01 with FOR UPDATE (adjustStock pattern):
  buyer A: SOLD
  buyer B: OUT_OF_STOCK
  final stock: 0
C01-control without FOR UPDATE:
  buyer A: SOLD
  buyer B: SOLD
  final stock: 0
PASS C01 locked race sold exactly 1 of 1
INFO C01-control unlocked race sold 2 of 1 (lost update reproduced)
```

Conclusion: the row lock is what prevents overselling. `adjustStock` writes an absolute value (`stock = next`), so without the lock the second buyer would overwrite the first buyer's decrement and the `stock >= 0` constraint would not notice.

## 4. Rollback round-trip for 0007 (R01–R03)

[`tools/test-rollback-0007.sh`](tools/test-rollback-0007.sh) on an empty cluster, using [`../rollback/0007_financial_integrity.down.sql.draft.txt`](../rollback/0007_financial_integrity.down.sql.draft.txt):

```
after 0001-0006       acl=4e6c05fbdc3b315b244efbf7678d5358 columns=2bcade61054b1051888374de6d27df44 constraints=406cbfa3c538f0559582afc0768a79c1 functions=bb3b8a3d9670bb96f4ab85da9fdb7811 history=f9c4352b184c3391a03344ee6340bad0 indexes=f38fd0ada853c7221cd4e085f5ffd6a6 memberships=38171eb747e77e11a779e753a79d4a58 relations=71b515ab919cdf246e300a804c8a5a4f roles=4552b2ea435ef0754f4d1b6eedb6e668 triggers=3331e4432605110350bdee342c393107
after 0007            acl=d76fbc7ccd379f274d7606aa2fcc6374 columns=2bcade61054b1051888374de6d27df44 constraints=047aaf606ad6f943416f684fc0a05b86 functions=b71ebbdf33770b65e2d7371739426737 history=228bbba9030c9a1f49c4e3d4fb056b21 indexes=f38fd0ada853c7221cd4e085f5ffd6a6 memberships=38171eb747e77e11a779e753a79d4a58 relations=71b515ab919cdf246e300a804c8a5a4f roles=4552b2ea435ef0754f4d1b6eedb6e668 triggers=02ac35bd0701c9da7f9e31de31a2891b
after 0007 down       acl=4e6c05fbdc3b315b244efbf7678d5358 columns=2bcade61054b1051888374de6d27df44 constraints=406cbfa3c538f0559582afc0768a79c1 functions=bb3b8a3d9670bb96f4ab85da9fdb7811 history=f9c4352b184c3391a03344ee6340bad0 indexes=f38fd0ada853c7221cd4e085f5ffd6a6 memberships=38171eb747e77e11a779e753a79d4a58 relations=71b515ab919cdf246e300a804c8a5a4f roles=4552b2ea435ef0754f4d1b6eedb6e668 triggers=3331e4432605110350bdee342c393107
rows kept: products=3 shops=2
second rollback: VBX_ROLLBACK_REFUSED: 0007 is not the latest applied migration
after 0007 re-applied acl=d76fbc7ccd379f274d7606aa2fcc6374 columns=2bcade61054b1051888374de6d27df44 constraints=047aaf606ad6f943416f684fc0a05b86 functions=b71ebbdf33770b65e2d7371739426737 history=228bbba9030c9a1f49c4e3d4fb056b21 indexes=f38fd0ada853c7221cd4e085f5ffd6a6 memberships=38171eb747e77e11a779e753a79d4a58 relations=71b515ab919cdf246e300a804c8a5a4f roles=4552b2ea435ef0754f4d1b6eedb6e668 triggers=02ac35bd0701c9da7f9e31de31a2891b
PASS R01 rollback returns exactly to the post-0006 schema
PASS R02 re-apply returns exactly to the full 0007 schema
PASS R03 0007 changes the fingerprint (the test is not vacuous)
```

The "after 0007" line equals the Supabase Development fingerprint. The rollback keeps all rows, removes only the 0007 rules and history row, and refuses to run twice.

## 5. Demo seed on the replica (D01–D04)

The seed's write step (`writeSeedData` in `apps/api/db/seed.ts`) was run as `vb_app` inside one transaction on a fresh replica (the Windows-only disposable-target guard in `seedLocal` was bypassed by a local harness for this run only; the committed seed still requires it).

| Id | Check | Result |
| --- | --- | --- |
| D01 | Seed commits; every order, shop order, order line, status change and refund is accepted by the 0005–0007 rules | pass: 6 orders, 8 shop orders, 11 order lines (46,700 cents), 20 status-history rows, 3 refunds |
| D02 | Two seeds of the same commit on two fresh databases produce identical content ([`tools/seed-digest.sql`](tools/seed-digest.sql)) | pass: all 8 digests equal |
| D03 | Seeding a database that already has accounts is refused | pass: `Seed refuses an existing account set` |
| D04 | Validation probes still pass on the seeded database; schema fingerprint unchanged | pass: 32/32, fingerprint = Supabase Development |

Seeded content (amounts in cents, computed by the backend rules and re-checked by the database):

```
order       buyer        state  items  ship  tax   total   shop orders (status, payout, refunded)
VB-DEMO01   buyer A      NC     10400  1500   833  12733   blueridge delivered 7535 · greenmtn shipped 3845
VB-DEMO02   buyer A      VA      5600     0   336   5936   shenandoah (pickup) ready_for_pickup 5320
VB-DEMO03   buyer B      TX      3200   500   305   4005   lonestar awaiting_shipment 3540
VB-DEMO04   buyer B      TX      3200   550   309   4059   steelcity cancelled 3590, refunded 4059 (seller cancel, stock restored)
VB-DEMO05   guest        CA      8300   700   653   9653   loom refunded 8585, refunded 9653 (admin, full)
VB-DEMO06   buyer A      OR     16000     0     0  16000   potomacglass delivered 12730, refunded 1500 (partial) · indigooak (pickup) picked_up 2470
```

Seed digests (run 1 = run 2):

```
orders 8c38b247348912a7249acadffb52efdb
vendor_orders 9ec87ec120c3df3435dc0829d58f4e73
order_items d5bab55ac024412aeed86b6c9fa3cedc
status_history 4a6977f9511576216098589a057216f7
refunds 501d36255dba4b380fa821a246ec15a4
products bdbc96288bcb410a34abf6c04d368c4a
users f43a54fceeb1dbdf599558ed26da47ff
shops c3224a65b3f666ec7497aa67a8182901
```

## 6. Offline application tests

| Check | Result |
| --- | --- |
| `bun test` in `apps/api` (Bun 1.4.4, no database, no network, empty environment) | 605 pass, 15 skip (opt-in PostgreSQL integration), 0 fail, 620 tests in 15 files |
| New `test/demo-orders.test.ts` | 6 pass, 256 assertions: determinism, money rules, transitions allowed by both the API flow and the 0005 trigger, refund cap, stock never negative |
| `tsc --noEmit` compared with `main` | No new errors. The sandbox has no `@types/bun`, so both trees report the same missing-Bun-types errors; the only extra line is the same `bun:test` message for the new test file. CI (with dependencies installed) is the authoritative typecheck. |
