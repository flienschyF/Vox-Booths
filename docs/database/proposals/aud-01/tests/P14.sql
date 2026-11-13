-- P14 | stage=B | role=vb_app | expect=ok | After 0010 the seller flows keep working: open a shop, submit verification, edit the profile
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state, founding) VALUES ('aud_shop_p14', 'aud-shop-p14', 'aud_applicant', 'P14', 'Ceramics', 'Asheville', 'NC', false);
INSERT INTO verifications (shop_id) VALUES ('aud_shop_p14');
SELECT role AS r FROM voxbazaar.become_seller('aud_applicant', 'aud_shop_p14') \gset
UPDATE verifications SET status = 'submitted', data = '{"businessType":"individual"}', submitted_at = now() WHERE shop_id = 'aud_shop_p14';
UPDATE shops SET name = 'P14 renamed', tagline = 'Handmade', shipping = shipping WHERE id = 'aud_shop_p14';
SELECT CASE WHEN :'r' = 'seller' AND (SELECT status FROM shops WHERE id = 'aud_shop_p14') = 'pending' THEN 'ok: seller, shop pending review' ELSE vbx_test.fail('seller, shop pending review') END AS check;
ROLLBACK;
