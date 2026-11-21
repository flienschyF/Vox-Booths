-- S14 | role=vb_app | expect=ok | RISK (documented): vb_app can change users.role; API must guard it
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
UPDATE users SET role = 'admin' WHERE id = 'val_buyer';
ROLLBACK;
