-- E21 | stage=AB | role=vb_migrator | expect=ok | F11: after the lease is taken over, the first worker's claim token can neither complete nor fail the mail
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT id AS mid, claim_token AS old FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-buyer@example.test' \gset
UPDATE mail_outbox SET claimed_at = now() - interval '6 minutes' WHERE id = :mid;   -- the first worker's lease expires
SELECT claim_token AS cur FROM voxbazaar.claim_outbox(10) WHERE id = :mid \gset
SELECT voxbazaar.complete_outbox(:mid, :'old') AS stale \gset
SELECT voxbazaar.fail_outbox(:mid, :'old', 'late');
SELECT CASE WHEN :'stale' = 'f' AND (SELECT sent_at IS NULL AND last_error IS NULL AND payload <> '{}'::jsonb FROM mail_outbox WHERE id = :mid) THEN 'ok: stale token ignored' ELSE vbx_test.fail('stale token ignored') END AS check;
SELECT voxbazaar.complete_outbox(:mid, :'cur') AS ok \gset
SELECT CASE WHEN :'ok' = 't' THEN 'ok: current lease completes' ELSE vbx_test.fail('current lease completes') END AS check;
ROLLBACK;
