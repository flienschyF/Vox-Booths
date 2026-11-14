-- K21 | stage=AB | role=vb_app | expect=ok | Sign out everywhere ends the access tokens of every device
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS a_sid, refresh_token AS a FROM voxbazaar.issue_login_session('aud_applicant', vbx_test.pw('aud_applicant')) \gset
SELECT session_id AS b_sid, refresh_token AS b FROM voxbazaar.issue_login_session('aud_applicant', vbx_test.pw('aud_applicant')) \gset
SELECT voxbazaar.logout_all_sessions(:'a');
SELECT count(*) AS va FROM voxbazaar.validate_access_session(:'a_sid', 'aud_applicant') \gset
SELECT count(*) AS vb FROM voxbazaar.validate_access_session(:'b_sid', 'aud_applicant') \gset
SELECT CASE WHEN :va = 0 AND :vb = 0 THEN 'ok: both invalid' ELSE vbx_test.fail('both invalid') END AS check;
ROLLBACK;
