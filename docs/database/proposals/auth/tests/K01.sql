-- K01 | stage=AB | role=vb_app | expect=ok | Two tabs refresh at once: the late duplicate gets nothing, the session survives
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: duplicate refused' ELSE vbx_test.fail('duplicate refused') END AS check;
SELECT refresh_token AS t2 FROM voxbazaar.rotate_login_session(:'t1') \gset
SELECT CASE WHEN length(:'t2') = 64 THEN 'ok: session still alive' ELSE vbx_test.fail('session still alive') END AS check;
ROLLBACK;
