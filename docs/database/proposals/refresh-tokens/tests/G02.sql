-- G02 | stage=AB | role=vb_migrator | expect=ok | RT02 closed: a backdated creation time is replaced by now()
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES ('rt_g02', 'aud_buyer', 'g02', now() + interval '1 day', now() - interval '5 years');
SELECT CASE WHEN (SELECT created_at = now() FROM refresh_tokens WHERE id = 'rt_g02') THEN 'ok: created_at forced to now' ELSE vbx_test.fail('created_at forced to now') END AS check;
ROLLBACK;
