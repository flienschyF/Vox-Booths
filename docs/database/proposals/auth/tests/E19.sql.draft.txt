-- E19 | stage=AB | role=vb_app | expect=error (permission denied for function complete_password_reset) | Before the 0011 cutover vb_app cannot complete a reset either
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.complete_password_reset('anything', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA');
ROLLBACK;
