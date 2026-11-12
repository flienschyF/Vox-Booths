-- G01 | stage=AB | role=vb_migrator | expect=error (VBX_TOKEN_POLICY) | RT02 closed: a 100-year session is refused (even for the owner)
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_g01', 'aud_buyer', 'g01', now() + interval '100 years');
ROLLBACK;
