-- N14 | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | An expired reset link is refused
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n14', 'aud_n14@example.test', 'Test aud_n14', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT voxbazaar.request_password_reset('aud_n14@example.test');
SELECT payload->>'token' AS link FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud_n14@example.test' \gset
UPDATE password_resets SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE user_id = 'aud_n14';
SELECT voxbazaar.complete_password_reset(:'link', 'New-horse-77', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA');
ROLLBACK;
