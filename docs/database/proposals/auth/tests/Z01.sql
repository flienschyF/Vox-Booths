-- Z01 | stage=B | role=vb_app | expect=error (permission denied) | RT01: vb_app cannot insert a login token
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_forged', 'aud_super_1', 'forged-hash', now() + interval '30 days');
ROLLBACK;
