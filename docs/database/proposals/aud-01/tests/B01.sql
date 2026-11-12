-- B01 | stage=AB | role=vb_migrator | expect=error (VBX_FORBIDDEN) | Operator bootstrap is refused once a Super Admin exists
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT * FROM voxbazaar.bootstrap_super_admin('aud_b01', 'b01@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'B01');
ROLLBACK;
