-- RT09 | kind=protected | role=vb_app | expect=ok | A reset token is not accepted as a login session (id prefix check in rotateRefresh)
-- Rolled back; runs on a disposable replica only.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('pr_x', 'aud_buyer', 'px-hash', now() + interval '1 hour');
WITH r AS (
UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'px-hash' AND id LIKE 'rt\_%' AND revoked_at IS NULL AND expires_at > now() RETURNING user_id
) SELECT CASE WHEN count(*) = 0 THEN 'confirmed: reset token refused as login session' ELSE public.vbx_probe_fail('reset token accepted as session') END AS result FROM r;
ROLLBACK;
