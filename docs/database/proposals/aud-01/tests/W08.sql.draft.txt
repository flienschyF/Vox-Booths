-- W08 | stage=AB | role=vb_app | expect=ok | Support re-enables a disabled buyer with a reason
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT status FROM voxbazaar.set_user_status(:'sp', 'aud_buyer_off', 'active', 'identity confirmed by phone') \gset
SELECT CASE WHEN :'status' = 'active' THEN 'ok: re-enabled' ELSE vbx_test.fail('re-enabled') END AS check;
ROLLBACK;
