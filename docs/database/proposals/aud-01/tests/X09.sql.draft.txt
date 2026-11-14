-- X09 | stage=AB | role=vb_migrator | expect=error (VBX_STAFF_SESSION_INVALID) | An idle session is refused (30 min)
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
UPDATE staff_sessions SET last_used_at = now() - interval '31 minutes';
SELECT voxbazaar.set_user_status(:'su', 'aud_buyer', 'disabled', 'idle session test');
ROLLBACK;
