-- W09 | stage=AB | role=vb_app | expect=ok | Super Admin removes staff access: Moderator becomes buyer, session and second factor removed
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session('aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT session_token AS mo FROM voxbazaar.open_staff_session('aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT role FROM voxbazaar.set_staff_role(:'su', 'aud_moderator', NULL, 'left the company') \gset
SELECT CASE WHEN :'role' = 'buyer' THEN 'ok: demoted' ELSE vbx_test.fail('demoted') END AS check;
SELECT count(*) AS n FROM voxbazaar.open_staff_session('aud_moderator', vbx_test.code('aud_moderator', 0)) \gset
SELECT CASE WHEN :n = 0 THEN 'ok: no session opened' ELSE vbx_test.fail('no session opened') END AS check;
ROLLBACK;
