-- N19 | stage=AB | role=vb_mailer | expect=error (permission denied) | The mail worker cannot read accounts
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT email FROM voxbazaar.users;
ROLLBACK;
