-- A08 | role=vb_app | expect=ok | Promoting a disabled account with activate=true re-activates it (today's API behaviour; see README question 2)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_staff_role('aud_super_1', 'aud_buyer_off', 'moderator', true);
DO $$ BEGIN IF NOT ((SELECT status = 'active' FROM users WHERE id = 'aud_buyer_off')) THEN RAISE EXCEPTION 'CHECK FAILED: not active'; END IF; END $$;
ROLLBACK;
