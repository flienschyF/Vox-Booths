-- Q06 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read or reset the throttle
-- Runs in its own transaction and is rolled back.
BEGIN;
DELETE FROM voxbazaar.login_throttle;
ROLLBACK;
