-- X04 | stage=AB | role=vb_app | expect=ok | A Super Admin id with ANOTHER staff member's valid code opens no session
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT count(*) AS n FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_support', 1)) \gset
SELECT CASE WHEN :n = 0 THEN 'ok: no session opened' ELSE vbx_test.fail('no session opened') END AS check;
ROLLBACK;
