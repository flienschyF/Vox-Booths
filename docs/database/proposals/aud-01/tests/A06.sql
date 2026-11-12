-- A06 | role=vb_app | expect=error (VBX_INVALID) | Unknown staff role is rejected
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.create_staff_user('aud_super_1', 'aud_a06', 'a06@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'A06', 'owner');
ROLLBACK;
