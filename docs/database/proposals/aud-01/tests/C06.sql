-- C06 | stage=A | role=vb_app | expect=ok | Legacy staff role UPDATE still works after 0008a
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET role = 'admin', staff_role = 'moderator' WHERE id = 'aud_buyer';
ROLLBACK;
