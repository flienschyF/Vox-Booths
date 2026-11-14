-- W17 | stage=AB | role=vb_app | expect=ok | Support disables a buyer with a reason; the reason is audited (owner decision 1)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT status FROM voxbazaar.set_user_status(:'sp', 'aud_buyer', 'disabled', 'chargeback fraud confirmed') \gset
SELECT CASE WHEN :'status' = 'disabled' AND EXISTS (SELECT 1 FROM audit_log WHERE actor = 'aud-support@example.test' AND action LIKE 'User aud-buyer@% (buyer): status disabled. Reason: chargeback fraud confirmed') THEN 'ok: disabled and audited' ELSE vbx_test.fail('disabled and audited') END AS check;
ROLLBACK;
