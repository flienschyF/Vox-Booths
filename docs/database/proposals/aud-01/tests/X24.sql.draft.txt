-- X24 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot re-enable a disabled staff account
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT voxbazaar.set_user_status(:'sp', 'aud_super_off', 'active', 'support attempt to re-enable staff');
ROLLBACK;
