-- O02 | stage=AB | role=vb_migrator | expect=error (users_staff_role_matches_role) | Admin without staff role is impossible
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
UPDATE users SET role = 'admin' WHERE id = 'aud_buyer';
ROLLBACK;
