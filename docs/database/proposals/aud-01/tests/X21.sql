-- X21 | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | After a second-factor reset, the staff member's open session stops working
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT voxbazaar.reset_staff_mfa(:'su', 'aud_support', 'phone lost') AS enr \gset
SELECT voxbazaar.set_user_status(:'sp', 'aud_buyer', 'disabled', 'old session must fail');
ROLLBACK;
