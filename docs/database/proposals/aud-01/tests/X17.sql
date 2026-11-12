-- X17 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot bootstrap a Super Admin
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.bootstrap_super_admin('aud_x17', 'x17@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'X17');
ROLLBACK;
