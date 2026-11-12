-- N16 | stage=AB | role=vb_migrator | expect=ok | An unknown email creates nothing and raises nothing (no account enumeration)
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('nobody@example.test');
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM mail_outbox WHERE to_email = 'nobody@example.test') THEN 'ok: nothing queued' ELSE vbx_test.fail('nothing queued') END AS check;
ROLLBACK;
