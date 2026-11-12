-- P02 | stage=B | role=vb_app | expect=error (permission denied) | Direct staff_role change is denied
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET staff_role = 'super_admin' WHERE id = 'aud_support';
ROLLBACK;
