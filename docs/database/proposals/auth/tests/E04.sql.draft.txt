-- E04 | stage=AB | role=vb_app | expect=error (permission denied) | RT03 fix: vb_app cannot read the mail outbox
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT payload FROM voxbazaar.mail_outbox;
ROLLBACK;
