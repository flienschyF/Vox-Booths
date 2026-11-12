-- N21 | stage=AB | role=vb_app | expect=error (permission denied) | The API cannot take mail from the outbox
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.claim_outbox(10);
ROLLBACK;
