-- P03 | stage=B | role=vb_app | expect=error (permission denied) | Direct shop_id change is denied
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET shop_id = 'aud_shop_b' WHERE id = 'aud_seller_a';
ROLLBACK;
