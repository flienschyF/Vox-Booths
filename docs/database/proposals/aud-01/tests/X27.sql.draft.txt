-- X27 | stage=AB | role=vb_app | expect=error (permission denied for function open_staff_session) | F6: the 0008 two-argument staff sign-in (no login session) is closed after 0009
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT * FROM voxbazaar.open_staff_session('aud_super_1', vbx_test.code('aud_super_1', 1));
ROLLBACK;
