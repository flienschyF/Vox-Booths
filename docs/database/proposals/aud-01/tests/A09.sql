-- A09 | role=vb_app | expect=ok | Super Admin removes staff access (PATCH staffRole null): admin -> buyer
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_staff_role('aud_super_1', 'aud_moderator', NULL);
DO $$ BEGIN IF NOT ((SELECT role = 'buyer' AND staff_role IS NULL FROM users WHERE id = 'aud_moderator')) THEN RAISE EXCEPTION 'CHECK FAILED: not removed'; END IF; END $$;
ROLLBACK;
