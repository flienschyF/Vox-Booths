-- I17 | role=vb_app | expect=error (orders_stripe_intent_unique) | One Stripe PaymentIntent maps to one order
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
INSERT INTO orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment) VALUES ('VAL-1','val_buyer','val-buyer@example.test','k','{"fullName":"V"}','{"state":"NC","zip":"28801"}',5600,600,434,6634,'{"provider":"stripe","status":"paid","intentId":"pi_val"}');
INSERT INTO vendor_orders (id, order_id, shop_id, items, delivery, processing_days, subtotal_cents, shipping_cents, tax_cents, platform_fee_cents, payout_cents, status) VALUES ('VAL-1-1','VAL-1','val_shop_a','[{"productId":"val_p_a1","title":"Mug","quantity":2,"unitCents":2800,"lineCents":5600}]','ship','[2,4]',5600,600,434,280,5920,'awaiting_shipment');
INSERT INTO orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment) VALUES ('VAL-2','val_buyer','val-buyer@example.test','k','{"fullName":"V"}','{"state":"NC","zip":"28801"}',5600,600,434,6634,'{"provider":"stripe","status":"paid","intentId":"pi_val"}');
ROLLBACK;
