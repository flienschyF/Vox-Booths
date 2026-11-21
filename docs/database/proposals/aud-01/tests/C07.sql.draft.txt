-- C07 | stage=A | role=vb_app | expect=ok | Before 0010 the legacy admin shop-review statements still work (API rollback stays possible)
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE shops SET featured = true WHERE id = 'aud_shop_b';
UPDATE shops SET status = 'suspended', status_reason = 'legacy path' WHERE id = 'aud_shop_b';
INSERT INTO verifications (shop_id, status) VALUES ('aud_shop_b', 'submitted');
UPDATE verifications SET status = 'verified' WHERE shop_id = 'aud_shop_b' AND status = 'submitted';
ROLLBACK;
