-- X28 | stage=AB | role=vb_app | expect=error (VBX_STAFF_SESSION_INVALID) | F6: staff sign-in refuses another user's login session, and logging out ends the staff session
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT count(*) AS n FROM voxbazaar.open_staff_session(vbx_test.login('aud_buyer'), 'aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT CASE WHEN :n = 0 THEN 'ok: another user''s login session refused' ELSE vbx_test.fail('another user''s login session refused') END AS check;
SELECT session_id AS ls, refresh_token AS rt FROM voxbazaar.issue_login_session('aud_moderator', vbx_test.pw('aud_moderator')) \gset
SELECT session_token AS st FROM voxbazaar.open_staff_session(:'ls', 'aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT voxbazaar.logout_session(:'rt') AS out \gset
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM voxbazaar.validate_access_session(:'ls', 'aud_moderator')) THEN 'ok: login session ended' ELSE vbx_test.fail('login session ended') END AS check;
SELECT * FROM voxbazaar.review_shop(:'st', 'aud_shop_b', NULL, NULL, true, NULL);
ROLLBACK;
