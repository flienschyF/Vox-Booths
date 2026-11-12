-- B02 | stage=AB | role=vb_migrator | expect=ok | Operator bootstrap works on a system with no Super Admin and returns an enrollment link (simulated, rolled back)
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
DELETE FROM staff_mfa;
UPDATE users SET role = 'buyer', staff_role = NULL WHERE staff_role = 'super_admin';
SELECT user_id, enrollment_token AS enr FROM voxbazaar.bootstrap_super_admin('aud_b02', 'b02@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'B02') \gset
SELECT CASE WHEN length(:'enr') = 64 THEN 'ok: enrollment link returned' ELSE vbx_test.fail('enrollment link returned') END AS check;
ROLLBACK;
