-- E03 | stage=AB | role=vb_app | expect=error (permission denied) | RT03 fix: vb_app cannot read reset links
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.password_resets;
ROLLBACK;
