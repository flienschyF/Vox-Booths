-- R03 | stage=B | role=vb_app | expect=error (permission denied) | RT05 closed: vb_app cannot read token hashes
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT count(*) FROM refresh_tokens;
ROLLBACK;
