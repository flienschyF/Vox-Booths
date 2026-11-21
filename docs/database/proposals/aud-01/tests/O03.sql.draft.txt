-- O03 | stage=AB | role=vb_migrator | expect=error (users_seller_has_shop) | Seller without a shop is impossible
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
UPDATE users SET role = 'seller' WHERE id = 'aud_buyer';
ROLLBACK;
