-- K26 | stage=AB | role=vb_migrator | expect=error (VBX_CREDENTIAL_CHANGED) | F10: a sign-in checked against the old password hash gets no session once the password changed
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT password_hash AS old FROM users WHERE id = 'aud_buyer' \gset
UPDATE users SET password_hash = '$argon2id$v=19$m=65536,t=2,p=1$bmV3c2FsdA$bmV3aGFzaA' WHERE id = 'aud_buyer';   -- e.g. a reset completed meanwhile
SELECT * FROM voxbazaar.issue_login_session('aud_buyer', :'old');
ROLLBACK;
