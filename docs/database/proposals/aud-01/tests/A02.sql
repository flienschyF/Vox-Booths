-- A02 | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot create staff
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.create_staff_user('aud_support', 'aud_a02', 'a02@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'A02', 'super_admin');
ROLLBACK;
