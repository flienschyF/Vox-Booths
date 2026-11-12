-- N03 | stage=AB | role=vb_app | expect=ok | RT01 closed: a wrong password gives no session
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n03', 'aud_n03@example.test', 'Test aud_n03', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n03@example.test', 'Wrong-horse-9') \gset
SELECT CASE WHEN :'outcome' = 'invalid' AND :'tok' = '' THEN 'ok: refused' ELSE vbx_test.fail('refused') END AS check;
ROLLBACK;
