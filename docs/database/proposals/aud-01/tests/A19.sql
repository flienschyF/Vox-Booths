-- A19 | role=vb_app | expect=error (VBX_SELF_CHANGE) | Nobody changes their own status
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_user_status('aud_support', 'aud_support', 'disabled');
ROLLBACK;
