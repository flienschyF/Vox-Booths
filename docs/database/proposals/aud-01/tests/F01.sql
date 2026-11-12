-- F01 | role=vb_app | expect=ok | Seller apply as a new visitor: register, create shop, become seller (same statements as seller.ts)
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name) VALUES ('aud_f01', 'f01@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'New Person');
INSERT INTO shops (id, slug, owner_id, name, category, city, state, founding) VALUES ('aud_shop_f01','aud-shop-f01','aud_f01','F01','Ceramics','Asheville','NC',false);
INSERT INTO verifications (shop_id) VALUES ('aud_shop_f01');
INSERT INTO payout_accounts (shop_id) VALUES ('aud_shop_f01');
SELECT role, shop_id FROM voxbazaar.become_seller('aud_f01', 'aud_shop_f01');
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN IF NOT ((SELECT role = 'seller' AND shop_id = 'aud_shop_f01' FROM users WHERE id = 'aud_f01')) THEN RAISE EXCEPTION 'CHECK FAILED: not a seller'; END IF; END $$;
DO $$ BEGIN IF NOT (EXISTS (SELECT 1 FROM audit_log WHERE actor = 'f01@example.test' AND action LIKE 'Role: became seller%')) THEN RAISE EXCEPTION 'CHECK FAILED: no audit row'; END IF; END $$;
ROLLBACK;
