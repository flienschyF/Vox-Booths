-- K10 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | No session for a disabled account
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.issue_verified_login('aud_buyer_off', vbx_test.pw('aud_buyer_off'));
ROLLBACK;
