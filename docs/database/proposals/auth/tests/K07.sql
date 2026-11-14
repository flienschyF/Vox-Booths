-- K07 | stage=AB | role=vb_migrator | expect=ok | A disabled account cannot refresh; its session is revoked
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
UPDATE users SET status = 'disabled' WHERE id = 'aud_buyer';
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: refused' ELSE vbx_test.fail('refused') END AS check;
SELECT CASE WHEN (SELECT revoked_reason FROM login_sessions WHERE id = :'t0_sid') = 'disabled' THEN 'ok: reason disabled' ELSE vbx_test.fail('reason disabled') END AS check;
ROLLBACK;
