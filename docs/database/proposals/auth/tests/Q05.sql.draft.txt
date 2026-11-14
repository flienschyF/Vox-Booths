-- Q05 | stage=AB | role=vb_migrator | expect=ok | Failures older than 15 minutes do not count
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
UPDATE login_throttle SET window_started_at = now() - interval '16 minutes' WHERE email = 'aud-buyer@example.test';
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT CASE WHEN voxbazaar.login_allowed('aud-buyer@example.test') THEN 'ok: not locked' ELSE vbx_test.fail('not locked') END AS check;
ROLLBACK;
