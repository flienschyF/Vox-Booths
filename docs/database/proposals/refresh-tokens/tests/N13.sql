-- N13 | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | A reset link works only once
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n13', 'aud_n13@example.test', 'Test aud_n13', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT voxbazaar.request_password_reset('aud_n13@example.test');
SELECT payload->>'token' AS link FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud_n13@example.test' \gset
SELECT voxbazaar.complete_password_reset(:'link', 'New-horse-77', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA');
SELECT voxbazaar.complete_password_reset(:'link', 'Other-horse-77', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA');
ROLLBACK;
