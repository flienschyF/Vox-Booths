-- S07 | role=vb_app | expect=error (permission denied) | vb_app cannot write status history directly
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
INSERT INTO order_status_history (vendor_order_id, order_id, to_status, actor, actor_type) VALUES ('x','x','shipped','a','staff');
ROLLBACK;
