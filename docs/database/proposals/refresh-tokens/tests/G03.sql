-- G03 | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | Unknown token kinds are refused
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('xx_g03', 'aud_buyer', 'g03', now() + interval '1 day');
ROLLBACK;
