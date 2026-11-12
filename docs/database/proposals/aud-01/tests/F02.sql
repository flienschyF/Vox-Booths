-- F02 | stage=AB | role=vb_app | expect=ok | Seller apply as a signed-in buyer
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state) VALUES ('aud_shop_f02','aud-shop-f02','aud_applicant','F02','Woodwork','Austin','TX');
SELECT voxbazaar.become_seller('aud_applicant', 'aud_shop_f02');
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
