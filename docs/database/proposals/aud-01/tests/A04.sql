-- A04 | role=vb_app | expect=error (VBX_FORBIDDEN) | A disabled Super Admin cannot act
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.create_staff_user('aud_super_off', 'aud_a04', 'a04@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'A04', 'support');
ROLLBACK;
