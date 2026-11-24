-- S09 | role=vb_app | expect=error (permission denied) | vb_app cannot update or delete refunds
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
UPDATE refunds SET amount_cents = 1;
ROLLBACK;
