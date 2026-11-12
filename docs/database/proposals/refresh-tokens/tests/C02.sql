-- C02 | stage=A | role=vb_app | expect=ok | Legacy rotateRefresh UPDATE still works after 0009a
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_c02', 'aud_buyer', 'c02', now() + interval '30 days');
UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'c02' AND revoked_at IS NULL RETURNING user_id;
ROLLBACK;
