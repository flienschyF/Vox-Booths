-- Y04 | stage=A | role=vb_app | expect=ok | Legacy reset-link INSERT (1 hour) still works and gets no session
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('pr_y04', 'aud_buyer', 'y04', now() + interval '1 hour');
SELECT CASE WHEN (SELECT session_id IS NULL FROM refresh_tokens WHERE id = 'pr_y04') THEN 'ok: no session' ELSE vbx_test.fail('no session') END AS check;
ROLLBACK;
