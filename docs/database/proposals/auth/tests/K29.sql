-- K29 | stage=AB | role=vb_migrator | expect=ok | Backend amendment: any password change ends every session at once (also outside complete_password_reset)
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS ls FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
UPDATE users SET password_hash = '$argon2id$v=19$m=65536,t=2,p=1$bmV3c2FsdA$bmV3aGFzaA' WHERE id = 'aud_buyer';
SELECT CASE WHEN NOT voxbazaar.auth_session_active('aud_buyer', :'ls') AND (SELECT revoked_reason FROM login_sessions WHERE id = :'ls') = 'password_reset'
            THEN 'ok: session ended (password_reset)' ELSE vbx_test.fail('session ended (password_reset)') END AS check;
ROLLBACK;
