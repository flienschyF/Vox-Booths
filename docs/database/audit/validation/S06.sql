-- S06 | role=vb_app | expect=error (permission denied) | vb_app cannot write order_items directly
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
INSERT INTO order_items (vendor_order_id, order_id, shop_id, line_no, product_id, title, quantity, unit_cents, line_cents) VALUES ('x','x','val_shop_a',1,'val_p_a1','t',1,1,1);
ROLLBACK;
