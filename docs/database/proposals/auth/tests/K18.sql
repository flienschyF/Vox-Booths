-- K18 | stage=AB | role=vb_migrator | expect=ok | Disabling an account ends its access tokens at once
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_login_session('aud_buyer', vbx_test.pw('aud_buyer')) \gset
UPDATE users SET status = 'disabled' WHERE id = 'aud_buyer';
SELECT count(*) AS v FROM voxbazaar.validate_access_session(:'t0_sid', 'aud_buyer') \gset
SELECT CASE WHEN :v = 0 THEN 'ok: invalid' ELSE vbx_test.fail('invalid') END AS check;
ROLLBACK;
