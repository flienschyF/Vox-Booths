-- P01 | stage=B | role=vb_app | expect=error (permission denied) | Direct role change is denied
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET role = 'admin' WHERE id = 'aud_buyer';
ROLLBACK;
