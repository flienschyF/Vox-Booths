-- Y02 | stage=A | role=vb_app | expect=ok | Legacy rotateRefresh (UPDATE then INSERT) still works
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_y02', 'aud_buyer', 'y02', now() + interval '30 days');
UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'y02' AND id LIKE 'rt\_%' AND revoked_at IS NULL AND expires_at > now() RETURNING user_id;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_y02b', 'aud_buyer', 'y02b', now() + interval '30 days');
ROLLBACK;
