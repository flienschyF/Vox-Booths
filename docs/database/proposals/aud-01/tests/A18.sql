-- A18 | role=vb_app | expect=error (VBX_FORBIDDEN) | Moderator has no users:manage permission
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_user_status('aud_moderator', 'aud_buyer', 'disabled');
ROLLBACK;
