-- N18 | stage=AB | role=vb_app | expect=error (VBX_INVALID) | The password policy is enforced in the database
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n18', 'aud_n18@example.test', 'Test aud_n18', 'short', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
ROLLBACK;
