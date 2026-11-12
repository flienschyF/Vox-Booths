-- N12 | stage=AB | role=vb_migrator | expect=ok | Reset flow: request, mailer claims the link, password changed once, every session ended
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n12', 'aud_n12@example.test', 'Test aud_n12', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT voxbazaar.request_password_reset('aud_n12@example.test');
SELECT payload->>'token' AS link FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud_n12@example.test' \gset
SELECT voxbazaar.complete_password_reset(:'link', 'New-horse-77', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA');
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE user_id = 'aud_n12' AND revoked_at IS NULL) THEN 'ok: sessions ended' ELSE vbx_test.fail('sessions ended') END AS check;
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n12@example.test', 'New-horse-77') \gset
SELECT CASE WHEN :'outcome' = 'ok' THEN 'ok: new password works' ELSE vbx_test.fail('new password works') END AS check;
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n12@example.test', 'Correct-horse-9') \gset
SELECT CASE WHEN :'outcome' = 'invalid' THEN 'ok: old password refused' ELSE vbx_test.fail('old password refused') END AS check;
ROLLBACK;
