-- S01 | role=vb_app | expect=error (permission denied) | vb_app cannot create tables in voxbazaar
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
CREATE TABLE voxbazaar.val_x (id int);
ROLLBACK;
