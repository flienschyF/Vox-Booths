-- X22 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot reset a staff member's second factor (staff credentials are outside Support's authority)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT voxbazaar.reset_staff_mfa(:'sp', 'aud_moderator', 'support attempt');
ROLLBACK;
