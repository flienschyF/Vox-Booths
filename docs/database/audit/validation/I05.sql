-- I05 | role=vb_app | expect=error (VBX_INVALID_ITEMS) | A line for another shop's product is rejected
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
INSERT INTO orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment) VALUES ('VAL-1','val_buyer','val-buyer@example.test','k','{"fullName":"V"}','{"state":"NC","zip":"28801"}',3600,900,434,4934,'{"provider":"none","status":"paid","paidAt":"2026-11-01T00:00:00Z"}');
INSERT INTO vendor_orders (id, order_id, shop_id, items, delivery, processing_days, subtotal_cents, shipping_cents, tax_cents, platform_fee_cents, payout_cents, status) VALUES ('VAL-1-1','VAL-1','val_shop_a','[{"productId":"val_p_b1","title":"Spoon","quantity":1,"unitCents":3600,"lineCents":3600}]','ship','[2,4]',3600,900,434,180,4320,'awaiting_shipment');
ROLLBACK;
