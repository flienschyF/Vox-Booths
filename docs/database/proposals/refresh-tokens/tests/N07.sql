-- N07 | stage=AB | role=vb_app | expect=ok | Logout revokes the session; it cannot be rotated afterwards
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n07', 'aud_n07@example.test', 'Test aud_n07', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT voxbazaar.revoke_login_session(:'tok');
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'tok') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: revoked' ELSE vbx_test.fail('revoked') END AS check;
ROLLBACK;
