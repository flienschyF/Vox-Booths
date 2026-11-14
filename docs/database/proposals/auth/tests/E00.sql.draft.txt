-- E00 | stage=AB | role=vb_app | expect=error (permission denied for function request_password_reset) | Before the 0011 cutover vb_app cannot queue reset links (no mail worker yet)
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
ROLLBACK;
