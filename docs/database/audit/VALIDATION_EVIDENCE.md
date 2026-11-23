# Database validation evidence

Date: 2026-11-12 · Environment: disposable local PostgreSQL 16.15 clusters (Unix socket, trust auth, no network), built from `main` with [`tools/build-local-replica.sh`](tools/build-local-replica.sh). **No hosted database was contacted.**

How to reproduce (any machine with PostgreSQL 16 or 17 binaries, run as a non-root user):

```bash
initdb -D /tmp/vbtest -U supabase_admin -A trust
pg_ctl -D /tmp/vbtest -o "-p 55450 -k /tmp -c listen_addresses=''" -l /tmp/vbtest.log start
export PGHOST=/tmp PGPORT=55450 VB_DISPOSABLE_TOKEN=$(openssl rand -hex 16)   # keep the token for this cluster
docs/database/audit/tools/build-local-replica.sh                 # enrolls the EMPTY cluster, then 0001-0007 (SHA-256 checked)
psql -d postgres -U vb_app -f docs/database/audit/validation/00_fixture.sql   # synthetic rows for the probes
docs/database/audit/tools/run-validation.sh                      # 32 probes
docs/database/audit/validation/C01_last_unit_race.sh             # last-unit race (adjustStock step only)
docs/database/audit/validation/C02_checkout_deadlock.sh          # full checkout statement order, deadlocks
docs/database/audit/tools/test-disposable-guard.sh               # guard refuses non-enrolled targets
psql -d postgres -U supabase_admin -At -f docs/database/audit/tools/fingerprint.sql
# the rollback round-trip needs its own NEW empty cluster (e.g. port 55451) and a new token:
docs/database/audit/tools/test-rollback-0007.sh
```

**Disposable-target guard** ([`tools/lib/disposable-guard.sh`](tools/lib/disposable-guard.sh)), used by every script that writes. It refuses unless: the connection goes only through `PGHOST` (Unix socket directory or loopback) and an explicit `PGPORT` other than 5432/6543, with `PGHOSTADDR`, `PGSERVICE`, `PGSERVICEFILE`, `PGOPTIONS`, `DATABASE_URL` and `MIGRATION_DATABASE_URL` unset; the server reports a socket or loopback address; the login is the local bootstrap superuser `supabase_admin`; no Supabase platform schema (`auth`, `storage`, `realtime`, `graphql`, `vault`, …) exists (`extensions` is accepted since the migrations PR 0008–0013, because 0008 needs pgcrypto there; tests G13/G14); and the `postgres` database carries the marker `voxbazaar-disposable-replica token=<VB_DISPOSABLE_TOKEN> system=<cluster system identifier>`. Only `build-local-replica.sh` writes that marker, and only on a pristine cluster (no extra databases or roles). A marker copied to another cluster fails because the system identifier differs. Results in section 7.

## 1. Schema fingerprint (build from `main` = Supabase Development)

A replica built with the repository tools produces exactly the fingerprint taken read-only from Supabase Development on 2026-11-10 (all 10 sections; table in [AUDIT_AND_GAP_REPORT.md §4](AUDIT_AND_GAP_REPORT.md#4-supabase-compatibility)). It was taken again after the validation suite and is unchanged.

## 2. Permission and integrity probes (32/32 pass)

Every probe runs as `vb_app` (the runtime role the API uses) inside `BEGIN … ROLLBACK`, so it leaves no data behind. `SET CONSTRAINTS ALL IMMEDIATE` forces the deferred commit-time checks to run inside the probe. Expected outcome and reason are in the first line of each file in [`validation/`](validation/). The suite was run on three separately built clusters (empty, with the demo seed, after the C02 checkouts) with identical results.

```
# VoxBazaar DB validation run 2026-11-12T08:15:40Z server=16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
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

Probe S14 is expected to **succeed**: it documents finding AUD-01 (`vb_app` may change `users.role`). Since the migrations PR 0008–0013, 0010 revokes that privilege and S14 expects `error (permission denied)`; S15–S17 cover the `vb_mailer` membership rule of 0009; S18 (with control S19) checks that no voxbazaar function is executable by PUBLIC. Re-run per docs/database/migrations/OPERATOR_STEPS_0008_0013.md §3.

Probes I06 and I14 report a different constraint than the most obvious one: an older 0003 check fires before the 0007 check (AUD-04), and the refund trigger rejects before the composite foreign key is evaluated. Both still reject the bad row.

## 3. Concurrency

### C01: two buyers, one unit (the `adjustStock` step only)

Two `vb_app` sessions start 0.2 s apart; each locks the product, waits 1.5 s, checks stock and decrements, like `adjustStock` in `apps/api/src/lib/inventory.ts`. The control run repeats the race without `FOR UPDATE`.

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

What C01 shows: the row lock prevents overselling. `adjustStock` writes an absolute value (`stock = next`), so without the lock the second buyer would overwrite the first buyer's decrement and `stock >= 0` would not notice. What C01 does **not** show: it starts from the lock and skips everything checkout does before it, so it cannot reveal deadlocks. An earlier version of these documents said sorted locking prevents checkout deadlocks; C02 shows that was wrong.

### C02: two full checkouts (statement order of `POST /api/orders`)

Each session runs, in one transaction: insert the order; per shop group, insert the vendor order (the 0006 trigger writes `order_items`, whose FK takes `FOR KEY SHARE` on the product), wait 1 s, then lock and decrement the product as `adjustStock` does; commit (deferred total checks). Scenarios: both buyers buy the same product; or each buys from two shops in opposite order. Modes: `current` (today), `nokey` (`FOR NO KEY UPDATE` per group) and `prelock` (lock every product of the order first, sorted, `FOR NO KEY UPDATE`).

```
same-product   current  A: ERROR:  deadlock detected B: COMMITTED          stock a1=9 b1=10
cross-shop     current  A: COMMITTED          B: ERROR:  deadlock detected stock a1=9 b1=9
same-product   nokey    A: COMMITTED          B: COMMITTED          stock a1=8 b1=10
cross-shop     nokey    A: ERROR:  deadlock detected B: COMMITTED          stock a1=9 b1=9
same-product   prelock  A: COMMITTED          B: COMMITTED          stock a1=8 b1=10
cross-shop     prelock  A: COMMITTED          B: COMMITTED          stock a1=8 b1=8
FINDING same-product/current: deadlock reproduced with today's lock pattern (AUD-13)
FINDING cross-shop/current: deadlock reproduced with today's lock pattern (AUD-13)
INFO same-product/nokey=2
INFO cross-shop/nokey=1
PASS same-product/prelock: both checkouts committed
PASS cross-shop/prelock: both checkouts committed
NOTE committed demo orders C02A*/C02B* stay in this disposable database (orders cannot be deleted by vb_app).
```

Result: today's statement order deadlocks in both scenarios (finding AUD-13; the aborted buyer gets HTTP 500, nothing is corrupted). `FOR NO KEY UPDATE` alone fixes the same-product case only; locking all products of the order first in one sorted pass fixes both. Not covered: the Bun driver itself, cancellations or refunds restoring stock at the same time, variant stock in JSONB, more than two buyers. The waits make the overlap certain; in production the window is shorter but the lock conflict is the same.

## 4. Rollback round-trip and guards for 0007 (R01–R03, R10–R15)

[`tools/test-rollback-0007.sh`](tools/test-rollback-0007.sh) on a new empty cluster, using [`../rollback/0007_financial_integrity.down.sql.draft.txt`](../rollback/0007_financial_integrity.down.sql.draft.txt). The guard checks run first and each must be refused without changing anything (R14); then the real rollback, a second attempt, and the re-apply:

```
after 0001-0006       acl=4e6c05fbdc3b315b244efbf7678d5358 columns=2bcade61054b1051888374de6d27df44 constraints=406cbfa3c538f0559582afc0768a79c1 functions=bb3b8a3d9670bb96f4ab85da9fdb7811 history=f9c4352b184c3391a03344ee6340bad0 indexes=f38fd0ada853c7221cd4e085f5ffd6a6 memberships=38171eb747e77e11a779e753a79d4a58 relations=71b515ab919cdf246e300a804c8a5a4f roles=4552b2ea435ef0754f4d1b6eedb6e668 triggers=3331e4432605110350bdee342c393107
after 0007            acl=d76fbc7ccd379f274d7606aa2fcc6374 columns=2bcade61054b1051888374de6d27df44 constraints=047aaf606ad6f943416f684fc0a05b86 functions=b71ebbdf33770b65e2d7371739426737 history=228bbba9030c9a1f49c4e3d4fb056b21 indexes=f38fd0ada853c7221cd4e085f5ffd6a6 memberships=38171eb747e77e11a779e753a79d4a58 relations=71b515ab919cdf246e300a804c8a5a4f roles=4552b2ea435ef0754f4d1b6eedb6e668 triggers=02ac35bd0701c9da7f9e31de31a2891b
PASS R10 wrong login (vb_app): permission denied to set role 
PASS R11 tampered checksum of 0003: VBX_ROLLBACK_REFUSED: migration history is not exactly 0001-0007 with the manifest checksums
PASS R12 migration lock held by another migrator: VBX_ROLLBACK_REFUSED: another migrator holds the migration lock
PASS R13 0007 object missing (drift): VBX_ROLLBACK_REFUSED: 0007 objects differ from the reviewed definitions
PASS R14 refused attempts left the 0007 schema unchanged
after 0007 down       acl=4e6c05fbdc3b315b244efbf7678d5358 columns=2bcade61054b1051888374de6d27df44 constraints=406cbfa3c538f0559582afc0768a79c1 functions=bb3b8a3d9670bb96f4ab85da9fdb7811 history=f9c4352b184c3391a03344ee6340bad0 indexes=f38fd0ada853c7221cd4e085f5ffd6a6 memberships=38171eb747e77e11a779e753a79d4a58 relations=71b515ab919cdf246e300a804c8a5a4f roles=4552b2ea435ef0754f4d1b6eedb6e668 triggers=3331e4432605110350bdee342c393107
rows kept: products=3 shops=2
PASS R15 second rollback (0007 no longer latest): VBX_ROLLBACK_REFUSED: migration history is not exactly 0001-0007 with the manifest checksums
after 0007 re-applied acl=d76fbc7ccd379f274d7606aa2fcc6374 columns=2bcade61054b1051888374de6d27df44 constraints=047aaf606ad6f943416f684fc0a05b86 functions=b71ebbdf33770b65e2d7371739426737 history=228bbba9030c9a1f49c4e3d4fb056b21 indexes=f38fd0ada853c7221cd4e085f5ffd6a6 memberships=38171eb747e77e11a779e753a79d4a58 relations=71b515ab919cdf246e300a804c8a5a4f roles=4552b2ea435ef0754f4d1b6eedb6e668 triggers=02ac35bd0701c9da7f9e31de31a2891b
PASS R01 rollback returns exactly to the post-0006 schema
PASS R02 re-apply returns exactly to the full 0007 schema
PASS R03 0007 changes the fingerprint (the test is not vacuous)
```

The "after 0007" line equals the Supabase Development fingerprint. The rollback keeps all rows and removes only the 0007 rules and history row. Guards: login must be `vb_migrator` (R10), migration history must match the manifest checksums exactly (R11, R15), the executor's advisory lock `(198616, 3001)` must be free (R12), and the 0007 objects must match their reviewed definitions (R13).

## 5. Demo seed on the replica (D01–D05)

The seed's write step (`writeSeedData` in `apps/api/db/seed.ts`) was run as `vb_app` inside one transaction on fresh enrolled replicas (the Windows-only disposable-target guard in `seedLocal` was bypassed by a local harness for these runs only; the committed seed still requires it).

| Id | Check | Result |
| --- | --- | --- |
| D01 | Seed commits; every order, shop order, order line, status change and refund is accepted by the 0005–0007 rules | pass: 6 orders, 8 shop orders, 11 order lines (46,700 cents), 20 status-history rows, 3 refunds |
| D02 | Two seeds of the same commit on two fresh databases produce identical content ([`tools/seed-digest.sql`](tools/seed-digest.sql); excludes random values and seed-time timestamps) | pass: all 8 digests equal |
| D03 | Seeding a database that already has accounts is refused | pass: `Seed refuses an existing account set` |
| D04 | Validation probes still pass on the seeded database; schema fingerprint unchanged | pass: 32/32, fingerprint = Supabase Development |
| D05 | Timeline is consistent ([`tools/seed-timeline.sql`](tools/seed-timeline.sql), 13 checks) | pass: 0 violations (the first version had 66, see below) |

**Timeline correction.** The first version backdated demo orders to fixed October dates, but the database records accounts, shops, verifications, status history (`recorded_at`) and stock changes at seed time and `vb_app` cannot backdate them. Now: accounts, shops and verifications are created at the first catalog date (2026-10-02), products keep their fixture dates, and every demo order event uses the seed transaction time, the same moment the database records it. Event order is the insertion order, as in the API.

```
check                                                                       first version   now
T1 order before its buyer account                                                       5     0
T2 shop before its owner account                                                        0     0
T3 product before its shop                                                             30     0
T4 order line before its product                                                       10     0
T5 shop order time differs from its order                                               0     0
T6 status recorded before the order                                                     0     0
T7 history JSON time before the order                                                   0     0
T8 history JSON time after the database recorded it                                     0     0
T9 refund before its order or after now                                                 0     0
T10 paidAt differs from order time                                                      0     0
T11 changed stock without updated_at                                                    1     0
T12 verification before the shop                                                        0     0
T13 history JSON time differs from the database record of the same change              20     0
```

Seeded content (amounts in cents, computed by the backend rules and re-checked by the database; unchanged by the timeline correction):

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
orders 899a7926e07c7c0daaf5a759ea064434
vendor_orders 6ef99a9a9457287262696d96817eaaf3
order_items d5bab55ac024412aeed86b6c9fa3cedc
status_history 4a6977f9511576216098589a057216f7
refunds 3555f798ddc1296c6588ae554bdf4ad4
products 60610c06ad1c2f6589530607cdf96dd0
users 0c03e2a9a160251a446bbdd479d6cc58
shops 2e0bee2578127f9045137a4fc47fe3e1
```

## 6. Offline application tests

| Check | Result |
| --- | --- |
| `bun test` in `apps/api` (Bun 1.4.4, no database, no network, empty environment) | 606 pass, 15 skip (opt-in PostgreSQL integration), 0 fail, 621 tests in 15 files |
| New `test/demo-orders.test.ts` | 7 pass, 283 assertions: determinism, money rules, transitions allowed by both the API flow and the 0005 trigger, refund cap, stock never negative, one event time |
| `tsc --noEmit` compared with `main` | No new errors. The sandbox has no `@types/bun`, so both trees report the same missing-Bun-types errors; the only extra line is the same `bun:test` message for the new test file. CI (with dependencies installed) is the authoritative typecheck. |

## 7. Disposable-target guard (G01–G12)

[`tools/test-disposable-guard.sh`](tools/test-disposable-guard.sh) against an enrolled replica. Each case changes one input; all must be refused before any SQL is written, except G12 (the enrolled cluster with its own token).

```
PASS G01 remote host -> PGHOST must be a Unix socket directory or loopback
PASS G02 Supabase pooler host -> PGHOST must be a Unix socket directory or loopback
PASS G03 default port 5432 -> set an explicit non-default PGPORT
PASS G04 pooler port 6543 -> set an explicit non-default PGPORT
PASS G05 PGHOSTADDR redirect -> PGHOSTADDR is set
PASS G06 PGSERVICE redirect -> PGSERVICE is set
PASS G07 DATABASE_URL present -> DATABASE_URL is set
PASS G08 no token -> VB_DISPOSABLE_TOKEN must be 32 lowercase hex characters
PASS G09 malformed token -> VB_DISPOSABLE_TOKEN must be 32 lowercase hex characters
PASS G10 token of another cluster -> enrollment marker missing or for another token/cluster
PASS G11 re-enroll an enrolled cluster -> cluster is already enrolled or not pristine; use a new empty cluster
PASS G12 the enrolled cluster with its own token is accepted
```
