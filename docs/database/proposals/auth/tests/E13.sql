-- E13 | stage=AB | role=vb_migrator | expect=ok | A link older than 1 hour is never sent; its token is cleared
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
UPDATE mail_outbox SET created_at = now() - interval '61 minutes' WHERE to_email = 'aud-buyer@example.test';
SELECT count(*) AS n FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-buyer@example.test' \gset
SELECT CASE WHEN :n = 0 AND (SELECT dead_at IS NOT NULL AND payload = '{}'::jsonb FROM mail_outbox WHERE to_email = 'aud-buyer@example.test') THEN 'ok: expired, cleared' ELSE vbx_test.fail('expired, cleared') END AS check;
ROLLBACK;
