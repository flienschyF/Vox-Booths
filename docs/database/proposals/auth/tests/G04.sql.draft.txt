-- G04 | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT04: a revoked token cannot be revived
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
UPDATE refresh_tokens SET revoked_at = now() WHERE id = 'rt_aud_buyer';
UPDATE refresh_tokens SET revoked_at = NULL WHERE id = 'rt_aud_buyer';
ROLLBACK;
