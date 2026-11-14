-- X10 | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A closed session is refused
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT voxbazaar.close_staff_session(:'su');
SELECT voxbazaar.set_user_status(:'su', 'aud_buyer', 'disabled', 'closed session test');
ROLLBACK;
