-- G05 | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | A reset token longer than 1 hour is refused
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('pr_g05', 'aud_buyer', 'g05', now() + interval '2 hours');
ROLLBACK;
