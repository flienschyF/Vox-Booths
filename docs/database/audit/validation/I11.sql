-- I11 | role=vb_app | expect=ok | Legal transitions are recorded with the actor from vbx.* settings
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
INSERT INTO orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment) VALUES ('VAL-1','val_buyer','val-buyer@example.test','k','{"fullName":"V"}','{"state":"NC","zip":"28801"}',5600,600,434,6634,'{"provider":"none","status":"paid","paidAt":"2026-11-01T00:00:00Z"}');
INSERT INTO vendor_orders (id, order_id, shop_id, items, delivery, processing_days, subtotal_cents, shipping_cents, tax_cents, platform_fee_cents, payout_cents, status) VALUES ('VAL-1-1','VAL-1','val_shop_a','[{"productId":"val_p_a1","title":"Mug","quantity":2,"unitCents":2800,"lineCents":5600}]','ship','[2,4]',5600,600,434,280,5920,'awaiting_shipment');
SELECT set_config('vbx.actor','val_seller_a',true), set_config('vbx.actor_type','seller',true);
UPDATE vendor_orders SET status='shipped', carrier='USPS', tracking='9400' WHERE id='VAL-1-1';
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM order_status_history WHERE vendor_order_id='VAL-1-1' AND from_status='awaiting_shipment' AND to_status='shipped' AND actor='val_seller_a' AND actor_type='seller' AND tracking='9400') THEN RAISE EXCEPTION 'history not recorded'; END IF; END $$;
ROLLBACK;
