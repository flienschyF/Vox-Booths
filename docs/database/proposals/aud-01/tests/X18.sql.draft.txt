-- X18 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot issue operator enrollment links
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.operator_issue_staff_enrollment('aud_super_1', NULL);
ROLLBACK;
