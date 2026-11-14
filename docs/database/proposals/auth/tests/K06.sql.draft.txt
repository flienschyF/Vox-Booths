-- K06 | stage=AB | role=vb_app | expect=ok | Sign out everywhere ends every device
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS a_sid, refresh_token AS a FROM voxbazaar.issue_verified_login('aud_applicant', vbx_test.pw('aud_applicant')) \gset
SELECT session_id AS b_sid, refresh_token AS b FROM voxbazaar.issue_verified_login('aud_applicant', vbx_test.pw('aud_applicant')) \gset
SELECT voxbazaar.logout_all_sessions(:'a') AS n2 \gset
SELECT CASE WHEN :n2 = 2 THEN 'ok: both sessions ended' ELSE vbx_test.fail('both sessions ended') END AS check;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'b') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: device B out' ELSE vbx_test.fail('device B out') END AS check;
ROLLBACK;
