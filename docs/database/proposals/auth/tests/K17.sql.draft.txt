-- K17 | stage=AB | role=vb_app | expect=ok | A sid only validates together with its own user (sub)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT voxbazaar.auth_session_active('aud_applicant', :'t0_sid')::int AS v \gset
SELECT CASE WHEN :v = 0 THEN 'ok: other user refused' ELSE vbx_test.fail('other user refused') END AS check;
ROLLBACK;
