-- X26 | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | review_shop with a forged or a plain login token is refused
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT refresh_token AS rt FROM voxbazaar.issue_verified_login('aud_moderator', vbx_test.pw('aud_moderator')) \gset
SELECT * FROM voxbazaar.review_shop(:'rt', 'aud_shop_b', 'approved', NULL, NULL, NULL);
ROLLBACK;
