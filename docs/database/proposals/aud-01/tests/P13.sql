-- P13 | role=vb_app | expect=error (permission denied) | vb_app cannot change who owns a shop
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE shops SET owner_id = 'aud_seller_a' WHERE id = 'aud_shop_b';
ROLLBACK;
