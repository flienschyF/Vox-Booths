-- RT01 | kind=risk | role=vb_app | expect=ok | vb_app can mint a login session for any user, including a Super Admin
-- Rolled back; runs on a disposable replica only.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_forged', 'aud_super_1', 'forged-hash', now() + interval '30 days');
-- the exact statement rotateRefresh() runs when a client presents a refresh token:
UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'forged-hash' AND id LIKE 'rt\_%' AND revoked_at IS NULL AND expires_at > now() RETURNING user_id;
ROLLBACK;
