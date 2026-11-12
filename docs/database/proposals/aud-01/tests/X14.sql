-- X14 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read second-factor secrets
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT secret FROM voxbazaar.staff_mfa;
ROLLBACK;
