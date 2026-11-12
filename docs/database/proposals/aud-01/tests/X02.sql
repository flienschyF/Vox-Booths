-- X02 | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | Passing a Super Admin user id where the session token goes is refused
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.create_staff_user('aud_super_1', 'aud_x02', 'x02@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'X02', 'super_admin');
ROLLBACK;
