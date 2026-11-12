-- A20 | role=vb_app | expect=error (VBX_INVALID) | Unknown status is rejected
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_user_status('aud_support', 'aud_buyer', 'banned');
ROLLBACK;
