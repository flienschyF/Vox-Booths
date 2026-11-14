-- W05 | stage=AB | role=vb_app | expect=ok | Support disables a seller with a reason; sessions revoked, reason audited (owner policy)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT refresh_token AS rt FROM voxbazaar.issue_verified_login('aud_seller_a', vbx_test.pw('aud_seller_a')) \gset
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT status FROM voxbazaar.set_user_status(:'sp', 'aud_seller_a', 'disabled', 'counterfeit listings reported') \gset
SELECT CASE WHEN :'status' = 'disabled' THEN 'ok: seller disabled' ELSE vbx_test.fail('seller disabled') END AS check;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'rt') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: seller session ended' ELSE vbx_test.fail('seller session ended') END AS check;
SELECT CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE actor = 'aud-support@example.test' AND action LIKE 'User aud-seller-a@% (seller): status disabled. Reason: counterfeit listings reported') THEN 'ok: reason audited' ELSE vbx_test.fail('reason audited') END AS check;
ROLLBACK;
