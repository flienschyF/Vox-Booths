-- RT06 | kind=info | role=vb_app | expect=ok | No limit on active sessions per user
-- Rolled back; runs on a disposable replica only.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) SELECT 'rt_many_' || g, 'aud_buyer', 'many-' || g, now() + interval '30 days' FROM generate_series(1, 1000) g;
SELECT CASE WHEN (SELECT count(*) FROM refresh_tokens WHERE user_id = 'aud_buyer' AND revoked_at IS NULL) >= 1000 THEN 'confirmed: 1000 active sessions for one user' ELSE public.vbx_probe_fail('1000 active sessions for one user') END AS result;
ROLLBACK;
