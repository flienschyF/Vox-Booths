-- P10 | stage=B | role=vb_app | expect=ok | Profile name changes still work
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET full_name = 'Renamed' WHERE id = 'aud_buyer';
ROLLBACK;
