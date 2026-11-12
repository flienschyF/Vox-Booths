-- C03 | stage=A | role=vb_app | expect=ok | Legacy reset-link INSERT (1 hour) still works after 0009a (closed by 0009b)
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('pr_c03', 'aud_buyer', 'c03', now() + interval '1 hour');
ROLLBACK;
