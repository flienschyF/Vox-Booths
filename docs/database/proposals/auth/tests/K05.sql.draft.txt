-- K05 | stage=AB | role=vb_app | expect=ok | Two devices are independent: logging out one leaves the other signed in
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS a_sid, refresh_token AS a FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT session_id AS b_sid, refresh_token AS b FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT voxbazaar.logout_session(:'a');
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'a') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: device A out' ELSE vbx_test.fail('device A out') END AS check;
SELECT refresh_token AS b2 FROM voxbazaar.rotate_login_session(:'b') \gset
SELECT CASE WHEN length(:'b2') = 64 THEN 'ok: device B still in' ELSE vbx_test.fail('device B still in') END AS check;
ROLLBACK;
