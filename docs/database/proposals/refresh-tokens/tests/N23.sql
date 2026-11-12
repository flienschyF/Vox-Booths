-- N23 | stage=AB | role=vb_migrator | expect=ok | A disabled account with the right password gets no session
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n23', 'aud_n23@example.test', 'Test aud_n23', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
UPDATE users SET status = 'disabled' WHERE id = 'aud_n23';
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n23@example.test', 'Correct-horse-9') \gset
SELECT CASE WHEN :'outcome' = 'disabled' AND :'tok' = '' THEN 'ok: refused' ELSE vbx_test.fail('refused') END AS check;
ROLLBACK;
