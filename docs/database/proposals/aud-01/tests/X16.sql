-- X16 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot call the internal actor check
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.staff_actor('x', ARRAY['super_admin']);
ROLLBACK;
