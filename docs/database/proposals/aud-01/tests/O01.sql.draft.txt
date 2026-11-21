-- O01 | stage=AB | role=vb_migrator | expect=error (users_shop_owned_fk) | Even the owner cannot point a user at a shop they do not own
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
UPDATE users SET shop_id = 'aud_shop_b' WHERE id = 'aud_seller_a';
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
