-- S14 | role=vb_app | expect=error (permission denied) | vb_app cannot change users.role (AUD-01 closed by 0010; until 0010 this succeeded)
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
UPDATE users SET role = 'admin' WHERE id = 'val_buyer';
ROLLBACK;
