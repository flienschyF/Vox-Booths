-- A14 | role=vb_app | expect=ok | One Super Admin may demote another while one stays active
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_staff_role('aud_super_1', 'aud_super_2', 'support');
ROLLBACK;
