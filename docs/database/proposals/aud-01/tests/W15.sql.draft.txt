-- W15 | stage=AB | role=vb_migrator | expect=ok | Recovery: the operator restarts a Super Admin's lost second factor with a reason; old session ends, new enrollment works
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT voxbazaar.operator_issue_staff_enrollment('aud_super_1', 'phone lost, owner approval #123') AS enr \gset
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM staff_sessions WHERE user_id = 'aud_super_1' AND revoked_at IS NULL) THEN 'ok: old sessions ended' ELSE vbx_test.fail('old sessions ended') END AS check;
SELECT secret_base32 AS sec FROM voxbazaar.staff_mfa_begin(:'enr') \gset
SELECT voxbazaar.staff_mfa_confirm(:'enr', vbx_test.totp(:'sec', 0)) AS confirmed \gset
SELECT CASE WHEN :'confirmed' = 't' THEN 'ok: re-enrolled' ELSE vbx_test.fail('re-enrolled') END AS check;
SELECT CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE actor = 'operator:vb_migrator' AND action LIKE 'Staff second factor RECOVERY: aud-super-1@%Reason: phone lost%') THEN 'ok: recovery audited' ELSE vbx_test.fail('recovery audited') END AS check;
ROLLBACK;
