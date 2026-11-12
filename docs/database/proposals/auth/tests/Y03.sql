-- Y03 | stage=A | role=vb_app | expect=ok | Legacy logout (revoke by hash) still works
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'aud-rt-hash' AND revoked_at IS NULL;
ROLLBACK;
