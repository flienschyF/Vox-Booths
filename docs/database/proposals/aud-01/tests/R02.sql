-- R02 | role=vb_app | expect=error (VBX_INVALID_TOKEN) | A used reset link cannot be used again
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES ('pr_r02', 'aud_buyer', 'r02-hash', now() + interval '1 hour', now() - interval '2 hours');
SELECT voxbazaar.reset_password('r02-hash', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaAx');
SELECT voxbazaar.reset_password('r02-hash', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaAy');
ROLLBACK;
