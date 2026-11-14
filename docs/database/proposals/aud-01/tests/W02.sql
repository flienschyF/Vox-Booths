-- W02 | stage=AB | role=vb_app | expect=ok | Super Admin promotes an active buyer to Support with a reason; an enrollment link is issued
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT role, staff_role, status, enrollment_token AS enr FROM voxbazaar.set_staff_role(:'su', 'aud_buyer', 'support', 'joins support team') \gset
SELECT CASE WHEN :'role' = 'admin' AND :'staff_role' = 'support' AND :'status' = 'active' AND length(:'enr') = 64 THEN 'ok: promoted with enrollment link' ELSE vbx_test.fail('promoted with enrollment link') END AS check;
ROLLBACK;
