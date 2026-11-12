-- N25 | stage=B | role=vb_app | expect=ok | Staff sign-in end to end: password in the database, then the TOTP second factor
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud-super-1@example.test', 'Super-horse-1') \gset
SELECT CASE WHEN :'outcome' = 'ok' THEN 'ok: password ok' ELSE vbx_test.fail('password ok') END AS check;
SELECT session_token AS st FROM voxbazaar.open_staff_session('aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT CASE WHEN length(:'st') = 64 THEN 'ok: staff session opened' ELSE vbx_test.fail('staff session opened') END AS check;
ROLLBACK;
