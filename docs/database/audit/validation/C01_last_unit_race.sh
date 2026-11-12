#!/usr/bin/env bash
# C01: two concurrent buyers for the last unit (val_p_last, stock=1), using the same pattern as adjustStock():
#      SELECT ... FOR UPDATE, check under the lock, then UPDATE. Expected: exactly one sale, final stock 0.
# C01-control: the same race WITHOUT FOR UPDATE (read, then write the value computed in the app).
#      Expected: both "succeed" (lost update) - shows why the lock is required.
# Local disposable database only. Changes are reverted at the end.
set -u
case "${PGHOST:-}" in /*|localhost|127.0.0.1) ;; *) echo "refusing: PGHOST must be local" >&2; exit 2;; esac
P="psql -X -At -U vb_app -v ON_ERROR_STOP=1"
buy_locked='BEGIN;
DO $$ DECLARE s int; BEGIN
  SELECT stock INTO s FROM products WHERE id = '"'val_p_last'"' FOR UPDATE;
  PERFORM pg_sleep(1.5);
  IF s < 1 THEN RAISE EXCEPTION '"'OUT_OF_STOCK'"'; END IF;
  UPDATE products SET stock = stock - 1 WHERE id = '"'val_p_last'"';
END $$;
COMMIT; SELECT '"'SOLD'"';'
buy_unlocked='BEGIN;
DO $$ DECLARE s int; BEGIN
  SELECT stock INTO s FROM products WHERE id = '"'val_p_last'"';
  PERFORM pg_sleep(1.5);
  IF s < 1 THEN RAISE EXCEPTION '"'OUT_OF_STOCK'"'; END IF;
  UPDATE products SET stock = s - 1 WHERE id = '"'val_p_last'"';
END $$;
COMMIT; SELECT '"'SOLD'"';'
race(){ $P -c "UPDATE products SET stock = 1 WHERE id='val_p_last'" >/dev/null
  ( $P -c "$1" 2>&1 | grep -m1 -oE 'SOLD|OUT_OF_STOCK' > /tmp/c01_a ) & sleep 0.2; ( $P -c "$1" 2>&1 | grep -m1 -oE 'SOLD|OUT_OF_STOCK' > /tmp/c01_b ) & wait
  echo "  buyer A: $(cat /tmp/c01_a)"; echo "  buyer B: $(cat /tmp/c01_b)"
  echo "  final stock: $($P -c "SELECT stock FROM products WHERE id='val_p_last'")"; }
echo "C01 with FOR UPDATE (adjustStock pattern):"; race "$buy_locked"
locked_sold=$(cat /tmp/c01_a /tmp/c01_b | grep -c SOLD)
echo "C01-control without FOR UPDATE:"; race "$buy_unlocked"
unlocked_sold=$(cat /tmp/c01_a /tmp/c01_b | grep -c SOLD)
$P -c "UPDATE products SET stock = 1 WHERE id='val_p_last'" >/dev/null; rm -f /tmp/c01_a /tmp/c01_b
[ "$locked_sold" = 1 ] && echo "PASS C01 locked race sold exactly 1 of 1" || echo "FAIL C01 locked race sold $locked_sold"
[ "$unlocked_sold" = 2 ] && echo "INFO C01-control unlocked race sold 2 of 1 (lost update reproduced)" || echo "INFO C01-control sold $unlocked_sold"
[ "$locked_sold" = 1 ]
