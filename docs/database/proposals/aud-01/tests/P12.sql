-- P12 | role=vb_app | expect=error (permission denied) | Internal helpers are not callable by vb_app
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.require_staff_actor('aud_super_1', ARRAY['super_admin']);
ROLLBACK;
