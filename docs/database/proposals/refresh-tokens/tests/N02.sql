-- N02 | stage=AB | role=vb_app | expect=ok | Login with the right password returns a session
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n02', 'aud_n02@example.test', 'Test aud_n02', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n02@example.test', 'Correct-horse-9') \gset
SELECT CASE WHEN :'outcome' = 'ok' AND length(:'tok') = 64 THEN 'ok: signed in' ELSE vbx_test.fail('signed in') END AS check;
ROLLBACK;
