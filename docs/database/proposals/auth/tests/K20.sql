-- K20 | stage=AB | role=vb_migrator | expect=ok | A completed password reset ends every access token
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_login_session('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT payload->>'token' AS link FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-buyer@example.test' \gset
SELECT voxbazaar.complete_password_reset(:'link', '$argon2id$v=19$m=65536,t=2,p=1$bmV3c2FsdA$bmV3aGFzaHZhbHVl');
SELECT count(*) AS v FROM voxbazaar.validate_access_session(:'t0_sid', 'aud_buyer') \gset
SELECT CASE WHEN :v = 0 THEN 'ok: sid invalid' ELSE vbx_test.fail('sid invalid') END AS check;
ROLLBACK;
