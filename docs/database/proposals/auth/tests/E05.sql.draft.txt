-- E05 | stage=AB | role=vb_migrator | expect=ok | Reset flow: request, worker claims, new Argon2id hash stored, every session and staff session ended, throttle cleared
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT session_token AS st FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT voxbazaar.record_login_failure('aud-support@example.test');
SELECT voxbazaar.record_login_failure('aud-support@example.test');
SELECT voxbazaar.record_login_failure('aud-support@example.test');
SELECT voxbazaar.record_login_failure('aud-support@example.test');
SELECT voxbazaar.request_password_reset('aud-support@example.test');
SELECT id AS mid, payload->>'token' AS link FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-support@example.test' \gset
SELECT voxbazaar.complete_password_reset(:'link', '$argon2id$v=19$m=65536,t=2,p=1$bmV3c2FsdA$bmV3aGFzaHZhbHVl') AS uid \gset
SELECT CASE WHEN :'uid' = 'aud_support' AND (SELECT password_hash FROM users WHERE id = 'aud_support') = '$argon2id$v=19$m=65536,t=2,p=1$bmV3c2FsdA$bmV3aGFzaHZhbHVl' THEN 'ok: password changed' ELSE vbx_test.fail('password changed') END AS check;
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM login_sessions WHERE user_id = 'aud_support' AND revoked_at IS NULL) AND NOT EXISTS (SELECT 1 FROM staff_sessions WHERE user_id = 'aud_support' AND revoked_at IS NULL) THEN 'ok: all sessions ended' ELSE vbx_test.fail('all sessions ended') END AS check;
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM login_throttle WHERE email = 'aud-support@example.test' AND (failures > 0 OR locked_until IS NOT NULL)) THEN 'ok: throttle cleared' ELSE vbx_test.fail('throttle cleared') END AS check;
ROLLBACK;
