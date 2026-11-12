-- N24 | stage=AB | role=vb_migrator | expect=ok | A session of an account disabled later cannot be rotated
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n24', 'aud_n24@example.test', 'Test aud_n24', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
UPDATE users SET status = 'disabled' WHERE id = 'aud_n24';
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'tok') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: refused' ELSE vbx_test.fail('refused') END AS check;
ROLLBACK;
