-- B02 | role=vb_migrator | expect=ok | Bootstrap works on a system with no Super Admin (simulated by the owner inside a rolled-back transaction)
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
UPDATE users SET role = 'buyer', staff_role = NULL WHERE staff_role = 'super_admin';
SELECT voxbazaar.bootstrap_super_admin('aud_b02', 'b02@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'B02');
DO $$ BEGIN IF NOT ((SELECT staff_role = 'super_admin' FROM users WHERE id = 'aud_b02')) THEN RAISE EXCEPTION 'CHECK FAILED: not created'; END IF; END $$;
ROLLBACK;
