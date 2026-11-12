#!/usr/bin/env bash
# C02: two concurrent checkouts replaying the exact statement order of POST /api/orders (routes/orders.ts):
#   insert order; then per shop group: insert vendor order (trigger derives order_items, whose FK takes FOR KEY SHARE
#   on each product), then adjustStock: SELECT ... FOR UPDATE on the product, UPDATE stock; COMMIT (deferred checks).
# Scenarios (each run twice on fresh fixture stock, buyers start 0.2 s apart):
#   same-product  : both buy val_p_a1                     -> FOR KEY SHARE (FK) vs FOR UPDATE (adjustStock)
#   cross-shop    : A buys a1 then b1, B buys b1 then a1  -> per-shop lock order is not global
# Modes: current     = FOR UPDATE per shop group, as adjustStock does today
#        nokey       = FOR NO KEY UPDATE per shop group (does not conflict with the FK's FOR KEY SHARE)
#        prelock     = candidate fix: before any insert, lock every product of the order once, sorted by id, with
#                      FOR NO KEY UPDATE; adjustStock then re-reads under locks the transaction already holds
# Result on 2026-11-12 (PG16): current deadlocks in both scenarios, nokey fixes only same-product, prelock fixes both.
# A deadlock aborts the whole checkout (no oversell, but the buyer gets an error). Disposable local database only.
set -u
. "$(cd "$(dirname "$0")/../tools" && pwd)/lib/disposable-guard.sh"
P="psql -X -At -U vb_app -v ON_ERROR_STOP=1"
reset_stock(){ $P -c "UPDATE products SET stock = 10 WHERE id IN ('val_p_a1','val_p_b1')" >/dev/null; }
# checkout <order_id> <mode> <product:shop:price:ship ...>
checkout(){ local oid=$1 mode=$2; shift 2; local items=0 ship=0 n=0 lock="FOR UPDATE" pre=""
  [ "$mode" = current ] || lock="FOR NO KEY UPDATE"
  if [ "$mode" = prelock ]; then pre="SELECT id FROM products WHERE id IN ($(for spec in "$@"; do printf "'%s'," "${spec%%:*}"; done | sed 's/,$//')) ORDER BY id FOR NO KEY UPDATE;"; fi
  for spec in "$@"; do IFS=: read -r pid shop price sh <<<"$spec"; items=$((items+price)); ship=$((ship+sh)); done
  local sql="BEGIN; $pre INSERT INTO orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment)
    VALUES ('$oid','val_buyer','val-buyer@example.test','k','{\"fullName\":\"V\"}','{\"state\":\"NC\",\"zip\":\"28801\"}',$items,$ship,0,$((items+ship)),'{\"provider\":\"none\",\"status\":\"paid\"}');"
  for spec in "$@"; do IFS=: read -r pid shop price sh <<<"$spec"; n=$((n+1)); fee=$(( (price*5+50)/100 ))
    sql+="INSERT INTO vendor_orders (id, order_id, shop_id, items, delivery, processing_days, subtotal_cents, shipping_cents, tax_cents, platform_fee_cents, payout_cents, status)
      VALUES ('$oid-$n','$oid','$shop','[{\"productId\":\"$pid\",\"title\":\"t\",\"quantity\":1,\"unitCents\":$price,\"lineCents\":$price}]','ship','[2,4]',$price,$sh,0,$fee,$((price+sh-fee)),'awaiting_shipment');
      SELECT pg_sleep(1);
      DO \$\$ DECLARE s int; BEGIN SELECT stock INTO s FROM products WHERE id = '$pid' $lock;
        IF s < 1 THEN RAISE EXCEPTION 'OUT_OF_STOCK'; END IF; UPDATE products SET stock = s - 1 WHERE id = '$pid'; END \$\$;"
  done
  $P -c "$sql COMMIT; SELECT 'COMMITTED';" 2>&1 | grep -m1 -oE 'COMMITTED|deadlock detected|OUT_OF_STOCK|ERROR.*' ; }
run(){ local name=$1 lock=$2 a=$3 b=$4; reset_stock
  ( checkout "C02A$RANDOM" "$lock" $a > /tmp/c02_a ) & sleep 0.2; ( checkout "C02B$RANDOM" "$lock" $b > /tmp/c02_b ) & wait
  results+="$name/$lock=$(cat /tmp/c02_a /tmp/c02_b | grep -c COMMITTED) "
  printf '%-14s %-8s A: %-18s B: %-18s stock a1=%s b1=%s\n' "$name" "$lock" "$(cat /tmp/c02_a)" "$(cat /tmp/c02_b)" \
    "$($P -c "SELECT stock FROM products WHERE id='val_p_a1'")" "$($P -c "SELECT stock FROM products WHERE id='val_p_b1'")"; }
results=""
A1=val_p_a1:val_shop_a:2800:600; B1=val_p_b1:val_shop_b:3600:900
for lock in current nokey prelock; do
  run same-product "$lock" "$A1" "$A1"
  run cross-shop   "$lock" "$A1 $B1" "$B1 $A1"
done
rm -f /tmp/c02_a /tmp/c02_b
for r in $results; do case "$r" in
  */current=2) echo "INFO ${r%=*}: no deadlock this run (timing-dependent)";;
  */current=*) echo "FINDING ${r%=*}: deadlock reproduced with today's lock pattern (AUD-13)";;
  */prelock=2) echo "PASS ${r%=*}: both checkouts committed";;
  */prelock=*) echo "FAIL ${r%=*}: candidate fix still deadlocks";;
  *) echo "INFO $r";; esac; done
echo "NOTE committed demo orders C02A*/C02B* stay in this disposable database (orders cannot be deleted by vb_app)."
[[ "$results" == *"same-product/prelock=2"* && "$results" == *"cross-shop/prelock=2"* ]]
