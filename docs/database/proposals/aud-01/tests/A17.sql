-- A17 | role=vb_app | expect=ok | Super Admin disables a staff account
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_user_status('aud_super_1', 'aud_moderator', 'disabled');
DO $$ BEGIN IF NOT (NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE user_id = 'aud_moderator' AND revoked_at IS NULL)) THEN RAISE EXCEPTION 'CHECK FAILED: sessions alive'; END IF; END $$;
ROLLBACK;
