-- W03 | stage=AB | role=vb_app | expect=ok | Promoting a DISABLED account does not re-activate it (owner policy)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT status, enrollment_token AS enr FROM voxbazaar.set_staff_role(:'su', 'aud_buyer_off', 'moderator', 'promotion of disabled account') \gset
SELECT CASE WHEN :'status' = 'disabled' THEN 'ok: still disabled' ELSE vbx_test.fail('still disabled') END AS check;
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = 'aud_buyer_off' AND status = 'active') THEN 'ok: account still disabled' ELSE vbx_test.fail('account still disabled') END AS check;
ROLLBACK;
