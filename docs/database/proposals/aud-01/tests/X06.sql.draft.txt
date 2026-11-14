-- X06 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A Moderator session cannot create staff
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS mo FROM voxbazaar.open_staff_session(vbx_test.login('aud_moderator'), 'aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT voxbazaar.create_staff_user(:'mo', 'aud_x06', 'x06@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'X06', 'super_admin');
ROLLBACK;
