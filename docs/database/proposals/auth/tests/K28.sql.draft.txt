-- K28 | stage=AB | role=vb_migrator | expect=error (VBX_SESSION_IMMUTABLE) | Backend amendment: a revoked session cannot be revived, even by the owner role
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS ls, refresh_token AS rt FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT voxbazaar.logout_session(:'rt');
UPDATE login_sessions SET revoked_at = NULL, revoked_reason = NULL WHERE id = :'ls';
ROLLBACK;
