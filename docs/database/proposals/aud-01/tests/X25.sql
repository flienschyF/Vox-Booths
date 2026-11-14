-- X25 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Support (no sellers:review permission) cannot review shops
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS sp FROM voxbazaar.open_staff_session(vbx_test.login('aud_support'), 'aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT * FROM voxbazaar.review_shop(:'sp', 'aud_shop_b', 'approved', NULL, NULL, NULL);
ROLLBACK;
