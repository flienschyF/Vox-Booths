-- W10 | stage=AB | role=vb_app | expect=ok | Lost device: Super Admin resets Support's second factor; new enrollment works
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT voxbazaar.reset_staff_mfa(:'su', 'aud_support', 'phone lost') AS enr \gset
SELECT secret_base32 AS sec FROM voxbazaar.staff_mfa_begin(:'enr') \gset
SELECT voxbazaar.staff_mfa_confirm(:'enr', vbx_test.totp(:'sec', 0)) AS confirmed \gset
SELECT CASE WHEN :'confirmed' = 't' THEN 'ok: re-enrolled' ELSE vbx_test.fail('re-enrolled') END AS check;
ROLLBACK;
