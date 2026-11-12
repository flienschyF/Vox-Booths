-- A01 | role=vb_app | expect=ok | Super Admin creates a staff account (POST /api/admin/staff, new email)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT role, staff_role FROM voxbazaar.create_staff_user('aud_super_1', 'aud_a01', 'a01@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'A01', 'moderator');
DO $$ BEGIN IF NOT ((SELECT role = 'admin' AND staff_role = 'moderator' FROM users WHERE id = 'aud_a01')) THEN RAISE EXCEPTION 'CHECK FAILED: not staff'; END IF; END $$;
DO $$ BEGIN IF NOT (EXISTS (SELECT 1 FROM audit_log WHERE actor = 'aud-super-1@example.test' AND action LIKE 'Staff created: a01@%')) THEN RAISE EXCEPTION 'CHECK FAILED: no audit row'; END IF; END $$;
ROLLBACK;
