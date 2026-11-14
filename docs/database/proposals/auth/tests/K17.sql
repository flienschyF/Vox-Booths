-- K17 | stage=AB | role=vb_app | expect=ok | A sid only validates together with its own user (sub)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_login_session('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT count(*) AS v FROM voxbazaar.validate_access_session(:'t0_sid', 'aud_applicant') \gset
SELECT CASE WHEN :v = 0 THEN 'ok: other user refused' ELSE vbx_test.fail('other user refused') END AS check;
ROLLBACK;
