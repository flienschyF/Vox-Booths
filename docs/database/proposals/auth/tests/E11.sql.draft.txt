-- E11 | stage=AB | role=vb_migrator | expect=ok | A failed send is recorded and re-offered at once
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT id AS mid, payload->>'token' AS link, claim_token AS ct FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-buyer@example.test' \gset
SELECT voxbazaar.fail_outbox(:mid, :'ct', 'SMTP 451 try later');
SELECT count(*) AS n FROM voxbazaar.claim_outbox(10) WHERE id = :mid \gset
SELECT CASE WHEN :n = 1 AND (SELECT last_error FROM mail_outbox WHERE id = :mid) = 'SMTP 451 try later' THEN 'ok: re-offered, error kept' ELSE vbx_test.fail('re-offered, error kept') END AS check;
ROLLBACK;
