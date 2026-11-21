-- X12 | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A disabled staff member's open session stops working at once
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT status FROM voxbazaar.set_user_status(:'su', 'aud_support', 'disabled', 'disable staff test');
SELECT voxbazaar.set_user_status(:'sp', 'aud_buyer', 'disabled', 'should be refused');
ROLLBACK;
