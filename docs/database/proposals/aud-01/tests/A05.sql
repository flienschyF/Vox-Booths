-- A05 | role=vb_app | expect=error (VBX_FORBIDDEN) | An unknown actor id cannot act
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.create_staff_user('usr_does_not_exist', 'aud_a05', 'a05@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'A05', 'support');
ROLLBACK;
