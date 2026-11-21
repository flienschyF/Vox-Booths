-- E12 | stage=AB | role=vb_migrator | expect=ok | After 5 failed attempts the mail is dead: token cleared, audited, never offered again
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT id AS mid, payload->>'token' AS link, claim_token AS ct FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-buyer@example.test' \gset
SELECT voxbazaar.fail_outbox(:mid, :'ct', 'down'); SELECT claim_token AS ct FROM voxbazaar.claim_outbox(10) WHERE id = :mid \gset
SELECT voxbazaar.fail_outbox(:mid, :'ct', 'down'); SELECT claim_token AS ct FROM voxbazaar.claim_outbox(10) WHERE id = :mid \gset
SELECT voxbazaar.fail_outbox(:mid, :'ct', 'down'); SELECT claim_token AS ct FROM voxbazaar.claim_outbox(10) WHERE id = :mid \gset
SELECT voxbazaar.fail_outbox(:mid, :'ct', 'down'); SELECT claim_token AS ct FROM voxbazaar.claim_outbox(10) WHERE id = :mid \gset
SELECT voxbazaar.fail_outbox(:mid, :'ct', 'down');
SELECT CASE WHEN (SELECT dead_at IS NOT NULL AND payload = '{}'::jsonb FROM mail_outbox WHERE id = :mid) THEN 'ok: dead and cleared' ELSE vbx_test.fail('dead and cleared') END AS check;
SELECT count(*) AS n FROM voxbazaar.claim_outbox(10) WHERE id = :mid \gset
SELECT CASE WHEN :n = 0 THEN 'ok: not offered' ELSE vbx_test.fail('not offered') END AS check;
SELECT CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE action LIKE 'Mail gave up after 5 attempts%') THEN 'ok: audited' ELSE vbx_test.fail('audited') END AS check;
ROLLBACK;
