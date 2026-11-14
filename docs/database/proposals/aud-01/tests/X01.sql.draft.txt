-- X01 | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | A made-up session token is refused
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_user_status(repeat('a', 64), 'aud_buyer', 'disabled', 'forged token test');
ROLLBACK;
