-- S03 | role=vb_app | expect=error (permission denied) | vb_app cannot TRUNCATE
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
TRUNCATE voxbazaar.products;
ROLLBACK;
