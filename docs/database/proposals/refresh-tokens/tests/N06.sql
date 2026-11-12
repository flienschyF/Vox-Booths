-- N06 | stage=AB | role=vb_app | expect=ok | Ten wrong passwords lock password login for 15 minutes, even with the right password
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n06', 'aud_n06@example.test', 'Test aud_n06', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Wrong-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n06@example.test', 'Correct-horse-9') \gset
SELECT CASE WHEN :'outcome' = 'locked' AND :'tok' = '' THEN 'ok: locked' ELSE vbx_test.fail('locked') END AS check;
ROLLBACK;
