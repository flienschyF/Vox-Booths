-- A10 | role=vb_app | expect=ok | Removing staff access from a non-staff account changes nothing
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_staff_role('aud_super_1', 'aud_seller_a', NULL);
DO $$ BEGIN IF NOT ((SELECT role = 'seller' FROM users WHERE id = 'aud_seller_a')) THEN RAISE EXCEPTION 'CHECK FAILED: seller changed'; END IF; END $$;
ROLLBACK;
