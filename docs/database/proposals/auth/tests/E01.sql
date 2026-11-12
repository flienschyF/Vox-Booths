-- E01 | stage=AB | role=vb_app | expect=ok | RT03 fix: requesting a reset returns nothing to the API
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test') AS r \gset
SELECT CASE WHEN :'r' = '' THEN 'ok: nothing returned' ELSE vbx_test.fail('nothing returned') END AS check;
ROLLBACK;
