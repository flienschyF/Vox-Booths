-- RT03 | kind=risk | role=vb_app | expect=ok | vb_app can create a password-reset token for any user and use it: account takeover without the email
-- Rolled back; runs on a disposable replica only.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('pr_forged', 'aud_super_1', 'reset-hash', now() + interval '1 hour');
-- the statements POST /api/auth/password-reset/confirm runs:
UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = 'reset-hash' AND id LIKE 'pr\_%' AND revoked_at IS NULL AND expires_at > now() RETURNING user_id;
UPDATE users SET password_hash = '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$YXR0YWNrZXI' WHERE id = 'aud_super_1';
SELECT CASE WHEN (SELECT password_hash = '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$YXR0YWNrZXI' FROM users WHERE id = 'aud_super_1') THEN 'confirmed: Super Admin password replaced' ELSE public.vbx_probe_fail('Super Admin password replaced') END AS result;
ROLLBACK;
