-- Z05 | stage=B | role=vb_app | expect=ok | After 0010 the whole legitimate session life cycle still works through functions
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT voxbazaar.logout_session(:'t1');
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t1') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: logged out' ELSE vbx_test.fail('logged out') END AS check;
ROLLBACK;
