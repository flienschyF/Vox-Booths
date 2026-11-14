-- K24 | stage=AB | role=vb_migrator | expect=ok | Session revocation amendment: disable then re-enable never revives an old session or access token
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS sid, refresh_token AS rt FROM voxbazaar.issue_login_session('aud_buyer', vbx_test.pw('aud_buyer')) \gset
UPDATE users SET status = 'disabled' WHERE id = 'aud_buyer';
UPDATE users SET status = 'active' WHERE id = 'aud_buyer';
SELECT count(*) AS v FROM voxbazaar.validate_access_session(:'sid', 'aud_buyer') \gset
SELECT CASE WHEN :v = 0 THEN 'ok: access token stays invalid after re-enable' ELSE vbx_test.fail('access token stays invalid after re-enable') END AS check;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'rt') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: refresh token stays dead' ELSE vbx_test.fail('refresh token stays dead') END AS check;
SELECT CASE WHEN (SELECT revoked_reason FROM login_sessions WHERE id = :'sid') = 'disabled' THEN 'ok: reason disabled' ELSE vbx_test.fail('reason disabled') END AS check;
ROLLBACK;
