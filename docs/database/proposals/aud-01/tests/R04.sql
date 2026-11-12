-- R04 | stage=AB | role=vb_app | expect=error (VBX_INVALID_TOKEN) | A login token is not a reset link
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.reset_password('aud-rt-hash', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaAx');
ROLLBACK;
