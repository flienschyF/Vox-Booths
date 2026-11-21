-- W11 | stage=AB | role=vb_app | expect=error (VBX_SELF_CHANGE) | Nobody changes their own role
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT * FROM voxbazaar.set_staff_role(:'su', 'aud_super_1', 'support', 'self change');
ROLLBACK;
