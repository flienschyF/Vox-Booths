-- A07 | role=vb_app | expect=ok | Super Admin promotes an existing buyer (POST /api/admin/staff, existing email)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_staff_role('aud_super_1', 'aud_buyer', 'support', true);
DO $$ BEGIN IF NOT ((SELECT role = 'admin' AND staff_role = 'support' FROM users WHERE id = 'aud_buyer')) THEN RAISE EXCEPTION 'CHECK FAILED: not promoted'; END IF; END $$;
ROLLBACK;
