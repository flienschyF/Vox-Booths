-- E07 | stage=AB | role=vb_migrator | expect=error (VBX_INVALID_TOKEN) | An expired reset link is refused
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT id AS mid, payload->>'token' AS link FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-buyer@example.test' \gset
UPDATE password_resets SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE user_id = 'aud_buyer';
SELECT voxbazaar.complete_password_reset(:'link', '$argon2id$v=19$m=65536,t=2,p=1$bmV3c2FsdA$bmV3aGFzaHZhbHVl');
ROLLBACK;
