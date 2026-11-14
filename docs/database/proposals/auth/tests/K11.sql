-- K11 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | No session for an unknown account id
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.issue_verified_login('usr_nobody', vbx_test.pw('usr_nobody'));
ROLLBACK;
