-- W19 | stage=AB | role=vb_app | expect=ok | Moderator approves a shop with the digest of the submission they reviewed: shop approved, verification verified, audited
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state) VALUES ('aud_shop_w19', 'aud-shop-w19', 'aud_applicant', 'Shop W19', 'Ceramics', 'Asheville', 'NC');
INSERT INTO verifications (shop_id) VALUES ('aud_shop_w19');
SELECT data_digest AS d FROM voxbazaar.submit_verification('aud_applicant', 'aud_shop_w19', '{"legal_name":"Real Person","tin":"111"}') \gset
SELECT session_token AS sm FROM voxbazaar.open_staff_session(vbx_test.login('aud_moderator'), 'aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT shop_status AS s FROM voxbazaar.review_shop(:'sm', 'aud_shop_w19', 'approved', NULL, NULL, :'d') \gset
SELECT CASE WHEN :'s' = 'approved' THEN 'ok: approved' ELSE vbx_test.fail('approved') END AS check;
SELECT CASE WHEN (SELECT status FROM verifications WHERE shop_id = 'aud_shop_w19') = 'verified' THEN 'ok: verification verified' ELSE vbx_test.fail('verification verified') END AS check;
SELECT CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE actor = 'aud-moderator@example.test' AND action = 'Seller Shop W19 -> approved') THEN 'ok: audited' ELSE vbx_test.fail('audited') END AS check;
ROLLBACK;
