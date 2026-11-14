-- X11 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | A demoted Super Admin's open session loses the right at once
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT session_token AS s2 FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_2'), 'aud_super_2', vbx_test.code('aud_super_2', 1)) \gset
SELECT role FROM voxbazaar.set_staff_role(:'su', 'aud_super_2', 'support', 'demotion test');
SELECT voxbazaar.create_staff_user(:'s2', 'aud_x11', 'x11@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'X11', 'super_admin');
ROLLBACK;
