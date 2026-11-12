-- Q04 | stage=AB | role=vb_app | expect=ok | Unknown emails behave exactly like known ones (no account enumeration)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT CASE WHEN voxbazaar.login_allowed('ghost@example.test') THEN 'ok: 9 failures: allowed' ELSE vbx_test.fail('9 failures: allowed') END AS check;
SELECT voxbazaar.record_login_failure('ghost@example.test');
SELECT CASE WHEN NOT voxbazaar.login_allowed('ghost@example.test') THEN 'ok: 10 failures: locked, same as a real account' ELSE vbx_test.fail('10 failures: locked, same as a real account') END AS check;
ROLLBACK;
