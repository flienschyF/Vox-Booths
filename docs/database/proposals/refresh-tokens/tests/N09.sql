-- N09 | stage=AB | role=vb_app | expect=error (permission denied) | RT03 closed: vb_app cannot read the mail outbox (where reset tokens wait for the mailer)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT payload FROM voxbazaar.mail_outbox;
ROLLBACK;
