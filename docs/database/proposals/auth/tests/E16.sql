-- E16 | stage=AB | role=vb_mailer | expect=error (permission denied) | Mail worker isolation: cannot read reset links or sessions
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.password_resets;
ROLLBACK;
