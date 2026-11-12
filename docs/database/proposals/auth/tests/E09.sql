-- E09 | stage=AB | role=vb_app | expect=error (VBX_INVALID) | Only Argon2id PHC hashes are accepted (no plain passwords reach the database)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.complete_password_reset('anything', 'Plaintext-password-1');
ROLLBACK;
