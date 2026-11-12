-- P05 | stage=B | role=vb_app | expect=error (permission denied) | Direct status change is denied
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET status = 'active' WHERE id = 'aud_super_off';
ROLLBACK;
