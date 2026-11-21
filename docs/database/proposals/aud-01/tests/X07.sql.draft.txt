-- X07 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A Support session cannot change staff roles
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT voxbazaar.set_staff_role(:'sp', 'aud_buyer', 'super_admin', 'escalation attempt');
ROLLBACK;
