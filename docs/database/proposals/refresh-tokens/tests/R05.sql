-- R05 | stage=B | role=vb_app | expect=error (permission denied) | The old pr_-token reset path (0008a reset_password) is closed
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.reset_password('x', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA');
ROLLBACK;
