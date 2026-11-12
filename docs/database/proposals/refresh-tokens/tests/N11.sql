-- N11 | stage=AB | role=vb_app | expect=ok | RT03 closed: requesting a reset returns nothing to the API
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n11', 'aud_n11@example.test', 'Test aud_n11', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT voxbazaar.request_password_reset('aud_n11@example.test') AS r \gset
SELECT CASE WHEN :'r' = '' THEN 'ok: nothing returned' ELSE vbx_test.fail('nothing returned') END AS check;
ROLLBACK;
