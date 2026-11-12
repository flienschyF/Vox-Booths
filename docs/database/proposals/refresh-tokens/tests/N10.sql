-- N10 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot read password verifiers
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT verifier FROM voxbazaar.user_credentials;
ROLLBACK;
