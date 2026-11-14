-- P14 | stage=B | role=vb_app | expect=ok | After 0010 the seller flows keep working: open a shop, submit verification, edit the profile
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state, founding) VALUES ('aud_shop_p14', 'aud-shop-p14', 'aud_applicant', 'P14', 'Ceramics', 'Asheville', 'NC', false);
INSERT INTO verifications (shop_id) VALUES ('aud_shop_p14');
SELECT role AS r FROM voxbazaar.become_seller('aud_applicant', 'aud_shop_p14') \gset
SELECT verification_status AS v FROM voxbazaar.submit_verification('aud_applicant', 'aud_shop_p14', '{"businessType":"individual"}') \gset
UPDATE shops SET name = 'P14 renamed', tagline = 'Handmade', shipping = shipping WHERE id = 'aud_shop_p14';
SELECT CASE WHEN :'r' = 'seller' AND :'v' = 'submitted' AND (SELECT status FROM shops WHERE id = 'aud_shop_p14') = 'pending' THEN 'ok: seller, verification submitted, shop pending review' ELSE vbx_test.fail('seller flows') END AS check;
ROLLBACK;
