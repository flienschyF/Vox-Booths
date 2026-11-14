-- X20 | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | An enrollment secret is shown only once
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT enrollment_token AS enr FROM voxbazaar.create_staff_user(:'su', 'aud_x20', 'x20@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'X20', 'support') \gset
SELECT secret_base32 FROM voxbazaar.staff_mfa_begin(:'enr');
SELECT secret_base32 FROM voxbazaar.staff_mfa_begin(:'enr');
ROLLBACK;
