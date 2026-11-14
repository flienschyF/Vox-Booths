-- Q03 | stage=AB | role=vb_migrator | expect=ok | The lock expires after 15 minutes
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
UPDATE login_throttle SET locked_until = now() - interval '1 second' WHERE email = 'aud-buyer@example.test';
SELECT CASE WHEN voxbazaar.login_allowed('aud-buyer@example.test') THEN 'ok: allowed again' ELSE vbx_test.fail('allowed again') END AS check;
SELECT session_id AS t_sid, refresh_token AS t FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
ROLLBACK;
