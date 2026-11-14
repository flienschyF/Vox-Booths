-- X03 | stage=AB | role=vb_app | expect=ok | A Super Admin id with a guessed code opens no session
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT count(*) AS n FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', '000000') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: no session opened' ELSE vbx_test.fail('no session opened') END AS check;
ROLLBACK;
