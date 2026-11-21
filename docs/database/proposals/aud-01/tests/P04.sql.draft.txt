-- P04 | stage=B | role=vb_app | expect=error (permission denied) | Direct password change is denied
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET password_hash = '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA' WHERE id = 'aud_super_1';
ROLLBACK;
