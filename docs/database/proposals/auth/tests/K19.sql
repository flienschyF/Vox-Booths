-- K19 | stage=AB | role=vb_migrator | expect=ok | Theft detection (reuse after 10 s) ends access tokens of that session at once
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_login_session('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
ALTER TABLE refresh_tokens DISABLE TRIGGER refresh_tokens_guard;
UPDATE refresh_tokens SET created_at = now() - interval '1 minute' WHERE session_id = :'t0_sid' AND revoked_at IS NULL;
ALTER TABLE refresh_tokens ENABLE TRIGGER refresh_tokens_guard;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: reuse refused' ELSE vbx_test.fail('reuse refused') END AS check;
SELECT count(*) AS v FROM voxbazaar.validate_access_session(:'t0_sid', 'aud_buyer') \gset
SELECT CASE WHEN :v = 0 THEN 'ok: sid invalid' ELSE vbx_test.fail('sid invalid') END AS check;
ROLLBACK;
