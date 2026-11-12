-- E02 | stage=AB | role=vb_migrator | expect=ok | Unknown email: same empty result, nothing queued (no enumeration)
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('nobody@example.test') AS r \gset
SELECT CASE WHEN :'r' = '' AND NOT EXISTS (SELECT 1 FROM mail_outbox WHERE to_email = 'nobody@example.test') THEN 'ok: silent' ELSE vbx_test.fail('silent') END AS check;
ROLLBACK;
