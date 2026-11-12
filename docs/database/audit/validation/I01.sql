-- I01 | role=vb_app | expect=ok | Valid single-shop checkout commits; order_items and history are derived
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
INSERT INTO orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment) VALUES ('VAL-1','val_buyer','val-buyer@example.test','k','{"fullName":"V"}','{"state":"NC","zip":"28801"}',5600,600,434,6634,'{"provider":"none","status":"paid","paidAt":"2026-11-01T00:00:00Z"}');
INSERT INTO vendor_orders (id, order_id, shop_id, items, delivery, processing_days, subtotal_cents, shipping_cents, tax_cents, platform_fee_cents, payout_cents, status) VALUES ('VAL-1-1','VAL-1','val_shop_a','[{"productId":"val_p_a1","title":"Mug","quantity":2,"unitCents":2800,"lineCents":5600}]','ship','[2,4]',5600,600,434,280,5920,'awaiting_shipment');
DO $$ BEGIN IF (SELECT count(*) FROM order_items WHERE vendor_order_id='VAL-1-1') <> 1 OR (SELECT count(*) FROM order_status_history WHERE vendor_order_id='VAL-1-1') <> 1 THEN RAISE EXCEPTION 'derivation missing'; END IF; END $$; SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
