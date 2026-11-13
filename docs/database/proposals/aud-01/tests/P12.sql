-- P12 | stage=B | role=vb_app | expect=error (VBX_FORBIDDEN) | After 0010 vb_app cannot mark a verification verified
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO verifications (shop_id) VALUES ('aud_shop_b');
UPDATE verifications SET status = 'submitted', submitted_at = now() WHERE shop_id = 'aud_shop_b';
UPDATE verifications SET status = 'verified' WHERE shop_id = 'aud_shop_b';
ROLLBACK;
