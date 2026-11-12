-- R01 | stage=AB | role=vb_app | expect=ok | Valid reset link changes the password once and revokes every session
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('pr_r01', 'aud_buyer', 'r01-hash', now() + interval '1 hour');
SELECT voxbazaar.reset_password('r01-hash', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaAx');
SELECT CASE WHEN (SELECT password_hash = '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaAx' FROM users WHERE id = 'aud_buyer') AND NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE user_id = 'aud_buyer' AND revoked_at IS NULL) THEN 'ok: changed, sessions revoked' ELSE vbx_test.fail('changed, sessions revoked') END AS check;
ROLLBACK;
