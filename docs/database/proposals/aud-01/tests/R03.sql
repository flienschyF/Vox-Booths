-- R03 | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | An expired reset link is rejected
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES ('pr_r03', 'aud_buyer', 'r03-hash', now() - interval '1 minute', now() - interval '2 hours');
SELECT voxbazaar.reset_password('r03-hash', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaAx');
ROLLBACK;
