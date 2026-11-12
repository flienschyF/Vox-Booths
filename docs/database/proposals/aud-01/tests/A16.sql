-- A16 | role=vb_app | expect=error (VBX_FORBIDDEN) | Support cannot disable a staff account
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_user_status('aud_support', 'aud_moderator', 'disabled');
ROLLBACK;
