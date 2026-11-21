-- W04 | stage=AB | role=vb_app | expect=ok | Super Admin explicitly re-activates a disabled staff account, with a reason
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT status FROM voxbazaar.set_user_status(:'su', 'aud_super_off', 'active', 'returned from leave') \gset
SELECT CASE WHEN :'status' = 'active' THEN 'ok: re-activated' ELSE vbx_test.fail('re-activated') END AS check;
SELECT CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE action LIKE 'User aud-super-off@% status active. Reason: returned from leave') THEN 'ok: reason audited' ELSE vbx_test.fail('reason audited') END AS check;
ROLLBACK;
