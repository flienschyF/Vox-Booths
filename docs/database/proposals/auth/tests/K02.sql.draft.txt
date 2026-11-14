-- K02 | stage=AB | role=vb_migrator | expect=ok | Reuse of a rotated token after 10 s is treated as theft: the whole session is revoked
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
ALTER TABLE refresh_tokens DISABLE TRIGGER refresh_tokens_guard;
UPDATE refresh_tokens SET created_at = now() - interval '1 minute' WHERE session_id = :'t0_sid' AND revoked_at IS NULL;
ALTER TABLE refresh_tokens ENABLE TRIGGER refresh_tokens_guard;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: reuse refused' ELSE vbx_test.fail('reuse refused') END AS check;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t1') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: descendant revoked too' ELSE vbx_test.fail('descendant revoked too') END AS check;
SELECT CASE WHEN (SELECT revoked_reason FROM login_sessions WHERE id = :'t0_sid') = 'reuse_detected' THEN 'ok: reason recorded' ELSE vbx_test.fail('reason recorded') END AS check;
ROLLBACK;
