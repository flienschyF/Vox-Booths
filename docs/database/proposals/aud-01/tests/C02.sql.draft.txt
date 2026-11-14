-- C02 | stage=A | role=vb_app | expect=ok | Legacy seller apply (INSERT shop, UPDATE role + shop_id) still works after 0008a
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name) VALUES ('aud_c02', 'c02@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'New Person');
INSERT INTO shops (id, slug, owner_id, name, category, city, state) VALUES ('aud_shop_c02','aud-shop-c02','aud_c02','C02','Ceramics','Asheville','NC');
UPDATE users SET role = 'seller', shop_id = 'aud_shop_c02' WHERE id = 'aud_c02';
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
