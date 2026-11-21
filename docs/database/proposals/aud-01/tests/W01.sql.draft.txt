-- W01 | stage=AB | role=vb_app | expect=ok | Super Admin creates a Moderator; the Moderator enrolls a second factor and signs in
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT enrollment_token AS enr FROM voxbazaar.create_staff_user(:'su', 'aud_w01', 'w01@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'W01', 'moderator') \gset
SELECT secret_base32 AS sec FROM voxbazaar.staff_mfa_begin(:'enr') \gset
SELECT voxbazaar.staff_mfa_confirm(:'enr', vbx_test.totp(:'sec', 0)) AS confirmed \gset
SELECT CASE WHEN :'confirmed' = 't' THEN 'ok: enrollment confirmed' ELSE vbx_test.fail('enrollment confirmed') END AS check;
SELECT session_token AS w01 FROM voxbazaar.open_staff_session(vbx_test.login('aud_w01'), 'aud_w01', vbx_test.totp(:'sec', 1)) \gset
SELECT CASE WHEN length(:'w01') = 64 THEN 'ok: moderator session opened' ELSE vbx_test.fail('moderator session opened') END AS check;
SELECT CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE actor = 'aud-super-1@example.test' AND action LIKE 'Staff created: w01@%') THEN 'ok: audited' ELSE vbx_test.fail('audited') END AS check;
ROLLBACK;
