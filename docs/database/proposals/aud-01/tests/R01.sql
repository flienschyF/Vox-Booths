-- R01 | role=vb_app | expect=ok | Valid reset link changes the password once and revokes every session
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES ('pr_r01', 'aud_buyer', 'r01-hash', now() + interval '1 hour', now() - interval '2 hours');
SELECT voxbazaar.reset_password('r01-hash', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaAx');
DO $$ BEGIN IF NOT ((SELECT password_hash = '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaAx' FROM users WHERE id = 'aud_buyer') AND NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE user_id = 'aud_buyer' AND revoked_at IS NULL)) THEN RAISE EXCEPTION 'CHECK FAILED: password not changed or sessions alive'; END IF; END $$;
ROLLBACK;
