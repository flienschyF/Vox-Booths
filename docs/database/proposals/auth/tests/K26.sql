-- K26 | stage=AB | role=vb_migrator | expect=ok | F10: a sign-in checked against the old password hash gets no session once the password changed
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT password_hash AS old FROM users WHERE id = 'aud_buyer' \gset
UPDATE users SET password_hash = '$argon2id$v=19$m=65536,t=2,p=1$bmV3c2FsdA$bmV3aGFzaA' WHERE id = 'aud_buyer';   -- e.g. a reset completed meanwhile
SELECT count(*) AS n FROM voxbazaar.issue_verified_login('aud_buyer', :'old') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: no session (the API answers 401, sign in again)' ELSE vbx_test.fail('no session') END AS check;
ROLLBACK;
