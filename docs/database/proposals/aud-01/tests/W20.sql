-- W20 | stage=AB | role=vb_app | expect=error (VBX_REASON_REQUIRED) | Rejecting or suspending a shop needs a reason the seller will see
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS sm FROM voxbazaar.open_staff_session('aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT * FROM voxbazaar.review_shop(:'sm', 'aud_shop_b', 'suspended', '  ', NULL);
ROLLBACK;
