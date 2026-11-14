-- C05 | stage=A | role=vb_app | expect=ok | Legacy password UPDATE still works after 0008a
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET password_hash = '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA' WHERE id = 'aud_buyer';
ROLLBACK;
