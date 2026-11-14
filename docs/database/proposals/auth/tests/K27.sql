-- K27 | stage=AB | role=vb_app | expect=ok | Backend contract: a staff account's access token is valid only with a live staff session bound to that login; staff_token_bound checks the pairing
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS ls FROM voxbazaar.issue_verified_login('aud_moderator', vbx_test.pw('aud_moderator')) \gset
SELECT session_id AS other FROM voxbazaar.issue_verified_login('aud_moderator', vbx_test.pw('aud_moderator')) \gset
SELECT CASE WHEN NOT voxbazaar.auth_session_active('aud_moderator', :'ls') THEN 'ok: staff login without a staff session is not enough' ELSE vbx_test.fail('staff login without a staff session is not enough') END AS check;
SELECT session_token AS st FROM voxbazaar.open_staff_session(:'ls', 'aud_moderator', vbx_test.code('aud_moderator', 1)) \gset
SELECT CASE WHEN voxbazaar.auth_session_active('aud_moderator', :'ls') AND NOT voxbazaar.auth_session_active('aud_moderator', :'other') THEN 'ok: valid only on the bound login' ELSE vbx_test.fail('valid only on the bound login') END AS check;
SELECT CASE WHEN voxbazaar.staff_token_bound('aud_moderator', :'ls', :'st') AND NOT voxbazaar.staff_token_bound('aud_moderator', :'other', :'st')
            AND NOT voxbazaar.staff_token_bound('aud_support', :'ls', :'st') THEN 'ok: staff_token_bound pairs token, login and user' ELSE vbx_test.fail('staff_token_bound pairs token, login and user') END AS check;
SELECT voxbazaar.close_staff_session(:'st');
SELECT CASE WHEN NOT voxbazaar.auth_session_active('aud_moderator', :'ls') THEN 'ok: closing the staff session ends staff access' ELSE vbx_test.fail('closing the staff session ends staff access') END AS check;
ROLLBACK;
