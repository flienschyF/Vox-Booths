-- Q07 | stage=AB | role=vb_app | expect=ok | Email case and spaces do not split the counter
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.record_login_failure(' AUD-Buyer@Example.TEST ');
SELECT voxbazaar.record_login_failure(' AUD-Buyer@Example.TEST ');
SELECT voxbazaar.record_login_failure(' AUD-Buyer@Example.TEST ');
SELECT voxbazaar.record_login_failure(' AUD-Buyer@Example.TEST ');
SELECT voxbazaar.record_login_failure(' AUD-Buyer@Example.TEST ');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT voxbazaar.record_login_failure('aud-buyer@example.test');
SELECT CASE WHEN NOT voxbazaar.login_allowed('aud-buyer@example.test') THEN 'ok: counted together' ELSE vbx_test.fail('counted together') END AS check;
ROLLBACK;
