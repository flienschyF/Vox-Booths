-- W14 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A promoted but still disabled account cannot start second-factor enrollment
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT status, enrollment_token AS enr FROM voxbazaar.set_staff_role(:'su', 'aud_buyer_off', 'moderator', 'promotion of disabled account') \gset
SELECT * FROM voxbazaar.staff_mfa_begin(:'enr');
ROLLBACK;
