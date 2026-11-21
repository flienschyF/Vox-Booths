-- Q01 | stage=AB | role=vb_app | expect=ok | A legitimate user who mistypes 3 times then signs in: allowed, and the counter is cleared
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT CASE WHEN voxbazaar.login_allowed('aud-buyer@example.test') THEN 'ok: allowed' ELSE vbx_test.fail('allowed') END AS check;
SELECT session_id AS t_sid, refresh_token AS t FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT CASE WHEN voxbazaar.login_allowed('aud-buyer@example.test') THEN 'ok: counter was reset by the successful sign-in' ELSE vbx_test.fail('counter was reset by the successful sign-in') END AS check;
ROLLBACK;
