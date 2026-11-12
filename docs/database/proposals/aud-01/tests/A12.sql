-- A12 | role=vb_app | expect=error (VBX_SELF_CHANGE) | Nobody changes their own role
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_staff_role('aud_super_1', 'aud_super_1', 'support');
ROLLBACK;
