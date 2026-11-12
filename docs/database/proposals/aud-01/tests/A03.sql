-- A03 | role=vb_app | expect=error (VBX_FORBIDDEN) | Moderator cannot create staff
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.create_staff_user('aud_moderator', 'aud_a03', 'a03@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'A03', 'support');
ROLLBACK;
