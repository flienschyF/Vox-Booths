-- X29 | stage=AB | role=vb_migrator | expect=ok | F7: after a lock expires, one wrong code does not lock the second factor again; the right code works
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS ls FROM voxbazaar.issue_verified_login('aud_support', vbx_test.pw('aud_support')) \gset
UPDATE staff_mfa SET failed_attempts = 5, locked_until = now() - interval '1 second' WHERE user_id = 'aud_support';   -- lock just expired
SELECT count(*) AS n FROM voxbazaar.open_staff_session(:'ls', 'aud_support', '000000') \gset
SELECT CASE WHEN (SELECT failed_attempts = 1 AND locked_until IS NULL FROM staff_mfa WHERE user_id = 'aud_support') THEN 'ok: new count, not locked' ELSE vbx_test.fail('new count, not locked') END AS check;
SELECT count(*) AS n FROM voxbazaar.open_staff_session(:'ls', 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT CASE WHEN :n = 1 THEN 'ok: right code opens a staff session' ELSE vbx_test.fail('right code opens a staff session') END AS check;
ROLLBACK;
