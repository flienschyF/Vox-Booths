-- RT02 | kind=risk | role=vb_app | expect=ok | vb_app chooses the expiry and the creation time freely (a 100-year session, a backdated row)
-- Rolled back; runs on a disposable replica only.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES ('rt_long', 'aud_buyer', 'long-hash', now() + interval '100 years', now() - interval '5 years');
SELECT CASE WHEN (SELECT expires_at > now() + interval '99 years' FROM refresh_tokens WHERE id = 'rt_long') THEN 'confirmed: 100-year session stored' ELSE public.vbx_probe_fail('100-year session stored') END AS result;
ROLLBACK;
