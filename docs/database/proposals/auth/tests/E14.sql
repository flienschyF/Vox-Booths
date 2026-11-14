-- E14 | stage=AB | role=vb_migrator | expect=ok | Confirming a send clears the token; a second confirmation changes nothing
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT id AS mid, payload->>'token' AS link, claim_token AS ct FROM voxbazaar.claim_outbox(10) WHERE to_email = 'aud-buyer@example.test' \gset
SELECT voxbazaar.complete_outbox(:mid, :'ct') AS a \gset
SELECT voxbazaar.complete_outbox(:mid, :'ct') AS b \gset
SELECT CASE WHEN :'a' = 't' AND :'b' = 'f' AND (SELECT payload = '{}'::jsonb FROM mail_outbox WHERE id = :mid) THEN 'ok: cleared once' ELSE vbx_test.fail('cleared once') END AS check;
ROLLBACK;
