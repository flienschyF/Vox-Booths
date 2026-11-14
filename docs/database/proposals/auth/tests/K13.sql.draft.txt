-- K13 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read or edit sessions directly
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.login_sessions;
ROLLBACK;
