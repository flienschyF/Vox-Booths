-- G04 | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT04 closed: a revoked session cannot be revived
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_g04', 'aud_buyer', 'g04', now() + interval '1 day');
UPDATE refresh_tokens SET revoked_at = now() WHERE id = 'rt_g04';
UPDATE refresh_tokens SET revoked_at = NULL WHERE id = 'rt_g04';
ROLLBACK;
