-- K04 | stage=AB | role=vb_app | expect=ok | P1 fix: logout with an already-rotated token also kills the token a racing refresh issued
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT voxbazaar.logout_session(:'t0');
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t1') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: new token dead after logout' ELSE vbx_test.fail('new token dead after logout') END AS check;
ROLLBACK;
