-- A13 | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot change staff roles
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_staff_role('aud_support', 'aud_buyer', 'support');
ROLLBACK;
