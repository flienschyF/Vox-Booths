-- N08 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read password-reset tokens
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.password_resets;
ROLLBACK;
