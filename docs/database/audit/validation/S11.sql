-- S11 | role=vb_app | expect=error (permission denied) | vb_app cannot rewrite the audit log
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
UPDATE audit_log SET action = 'x';
ROLLBACK;
