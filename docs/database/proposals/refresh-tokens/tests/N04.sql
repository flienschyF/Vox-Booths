-- N04 | stage=AB | role=vb_app | expect=ok | RT01 closed: naming another account (here a Super Admin) without its password gives no session
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud-super-1@example.test', '') \gset
SELECT CASE WHEN :'outcome' = 'invalid' AND :'tok' = '' THEN 'ok: refused' ELSE vbx_test.fail('refused') END AS check;
ROLLBACK;
