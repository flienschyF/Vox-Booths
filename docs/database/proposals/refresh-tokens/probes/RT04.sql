-- RT04 | kind=risk | role=vb_app | expect=ok | A revoked session (logout, disable, password reset) can be revived by clearing revoked_at
-- Rolled back; runs on a disposable replica only.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked_at) VALUES ('rt_old', 'aud_buyer', 'old-hash', now() + interval '30 days', now());
UPDATE refresh_tokens SET revoked_at = NULL WHERE id = 'rt_old';
UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'old-hash' AND id LIKE 'rt\_%' AND revoked_at IS NULL AND expires_at > now() RETURNING user_id;
ROLLBACK;
