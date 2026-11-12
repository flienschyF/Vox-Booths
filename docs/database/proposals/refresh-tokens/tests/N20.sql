-- N20 | stage=AB | role=vb_mailer | expect=error (permission denied) | The mail worker cannot create reset links
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
ROLLBACK;
