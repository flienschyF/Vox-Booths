-- X23 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot create staff accounts
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT * FROM voxbazaar.create_staff_user(:'sp', 'aud_x23', 'x23@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'X23', 'support');
ROLLBACK;
