-- W16 | stage=AB | role=vb_migrator | expect=error (VBX_REASON_REQUIRED) | Recovery of an enrolled account is refused without a reason
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.operator_issue_staff_enrollment('aud_super_1', NULL);
ROLLBACK;
