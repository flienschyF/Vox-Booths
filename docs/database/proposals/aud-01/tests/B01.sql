-- B01 | role=vb_app | expect=error (VBX_FORBIDDEN) | First-Super-Admin bootstrap is inert once a Super Admin exists
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.bootstrap_super_admin('aud_b01', 'b01@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'B01');
ROLLBACK;
