-- A15 | role=vb_app | expect=ok | Support disables a buyer; every session of that buyer is revoked
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_user_status('aud_support', 'aud_buyer', 'disabled');
DO $$ BEGIN IF NOT ((SELECT status = 'disabled' FROM users WHERE id = 'aud_buyer') AND NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE user_id = 'aud_buyer' AND revoked_at IS NULL)) THEN RAISE EXCEPTION 'CHECK FAILED: not disabled or sessions alive'; END IF; END $$;
ROLLBACK;
