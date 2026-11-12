-- C01 | stage=A | role=vb_app | expect=ok | Legacy issueRefresh INSERT (30 days) still works after 0009a
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_c01', 'aud_buyer', 'c01', now() + interval '30 days');
ROLLBACK;
