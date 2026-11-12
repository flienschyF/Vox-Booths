-- P03 | role=vb_app | expect=error (permission denied) | Direct shop_id change is denied (would grant another seller's shop)
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET shop_id = 'aud_shop_b' WHERE id = 'aud_seller_a';
ROLLBACK;
