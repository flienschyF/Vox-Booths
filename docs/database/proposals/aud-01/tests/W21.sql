-- W21 | stage=AB | role=vb_app | expect=ok | Super Admin suspends with a reason and features a shop; status unchanged when only featuring
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT shop_status AS s, shop_featured AS f FROM voxbazaar.review_shop(:'su', 'aud_shop_a', NULL, NULL, true, NULL) \gset
SELECT CASE WHEN :'s' = 'approved' AND :'f' = 't' THEN 'ok: featured, status kept' ELSE vbx_test.fail('featured, status kept') END AS check;
SELECT shop_status AS s, shop_status_reason AS r FROM voxbazaar.review_shop(:'su', 'aud_shop_a', 'suspended', 'counterfeit listings', NULL, NULL) \gset
SELECT CASE WHEN :'s' = 'suspended' AND :'r' = 'counterfeit listings' THEN 'ok: suspended with reason' ELSE vbx_test.fail('suspended with reason') END AS check;
ROLLBACK;
