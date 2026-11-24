-- S10 | role=vb_app | expect=error (permission denied) | vb_app cannot alter migration history
-- Each case runs in its own transaction and is rolled back. Expected outcome is in the header line.
BEGIN;
DELETE FROM schema_migrations;
ROLLBACK;
