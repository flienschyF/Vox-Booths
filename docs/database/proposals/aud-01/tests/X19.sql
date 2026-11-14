-- X19 | stage=AB | role=vb_app | expect=ok | A staff account without a confirmed second factor cannot open a session
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT enrollment_token AS enr FROM voxbazaar.set_staff_role(:'su', 'aud_buyer', 'support', 'promotion test') \gset
SELECT count(*) AS n FROM voxbazaar.open_staff_session(vbx_test.login('aud_buyer'), 'aud_buyer', '123456') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: no session opened' ELSE vbx_test.fail('no session opened') END AS check;
ROLLBACK;
