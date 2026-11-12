-- N17 | stage=AB | role=vb_app | expect=ok | Long passwords are not truncated (bcrypt over SHA-256): a change after byte 72 is a different password
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n17', 'aud_n17@example.test', 'Test aud_n17', 'Ab1xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n17@example.test', 'Ab1xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxy') \gset
SELECT CASE WHEN :'outcome' = 'invalid' THEN 'ok: different password refused' ELSE vbx_test.fail('different password refused') END AS check;
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n17@example.test', 'Ab1xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx') \gset
SELECT CASE WHEN :'outcome' = 'ok' THEN 'ok: exact password accepted' ELSE vbx_test.fail('exact password accepted') END AS check;
ROLLBACK;
