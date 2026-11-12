-- R05 | role=vb_app | expect=error (VBX_INVALID) | Only argon2id hashes are accepted
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES ('pr_r05', 'aud_buyer', 'r05-hash', now() + interval '1 hour', now() - interval '2 hours');
SELECT voxbazaar.reset_password('r05-hash', 'plaintext');
ROLLBACK;
