-- Q02 | stage=AB | role=vb_app | expect=error (VBX_LOCKED) | After 10 failures in 15 minutes sign-in is locked, even with the right password
-- Runs in its own transaction and is rolled back.
BEGIN;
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
SELECT CASE WHEN NOT voxbazaar.login_allowed('aud-buyer@example.test') THEN 'ok: locked' ELSE vbx_test.fail('locked') END AS check;
SELECT * FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer'));
ROLLBACK;
