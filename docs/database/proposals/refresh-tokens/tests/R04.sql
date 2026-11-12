-- R04 | stage=B | role=vb_app | expect=error (permission denied) | RT04 closed: vb_app cannot update tokens
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE refresh_tokens SET revoked_at = NULL;
ROLLBACK;
