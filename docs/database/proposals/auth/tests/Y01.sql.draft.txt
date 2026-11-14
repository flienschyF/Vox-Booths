-- Y01 | stage=A | role=vb_app | expect=ok | Legacy issueRefresh INSERT still works and is given its own session
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_y01', 'aud_buyer', 'y01', now() + interval '30 days');
SELECT CASE WHEN (SELECT session_id = 'ls_rt_y01' FROM refresh_tokens WHERE id = 'rt_y01') THEN 'ok: session assigned' ELSE vbx_test.fail('session assigned') END AS check;
ROLLBACK;
