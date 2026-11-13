-- W19 | stage=AB | role=vb_app | expect=ok | Moderator approves a shop through review_shop: status set, submitted verification verified, audited
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state) VALUES ('aud_shop_w19', 'aud-shop-w19', 'aud_applicant', 'Shop W19', 'Ceramics', 'Asheville', 'NC');
INSERT INTO verifications (shop_id) VALUES ('aud_shop_w19');
UPDATE verifications SET status = 'submitted', submitted_at = now() WHERE shop_id = 'aud_shop_w19';
SELECT session_token AS sm FROM voxbazaar.open_staff_session('aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT shop_status AS s FROM voxbazaar.review_shop(:'sm', 'aud_shop_w19', 'approved', NULL, NULL) \gset
SELECT CASE WHEN :'s' = 'approved' THEN 'ok: approved' ELSE vbx_test.fail('approved') END AS check;
SELECT CASE WHEN (SELECT status FROM verifications WHERE shop_id = 'aud_shop_w19') = 'verified' THEN 'ok: verification verified' ELSE vbx_test.fail('verification verified') END AS check;
SELECT CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE actor = 'aud-moderator@example.test' AND action = 'Seller Shop W19 -> approved') THEN 'ok: audited' ELSE vbx_test.fail('audited') END AS check;
ROLLBACK;
