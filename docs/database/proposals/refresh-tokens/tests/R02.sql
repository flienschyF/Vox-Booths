-- R02 | stage=B | role=vb_app | expect=error (permission denied) | RT03 closed: vb_app cannot insert a reset token
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('pr_forged', 'aud_super_1', 'reset-hash', now() + interval '1 hour');
ROLLBACK;
