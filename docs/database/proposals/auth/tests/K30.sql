-- K30 | stage=AB | role=vb_app | expect=ok | Backend contract: session_for_refresh returns the session of a live refresh token, nothing after rotation or logout
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS ls, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT session_id AS got FROM voxbazaar.session_for_refresh(:'t1') \gset
SELECT CASE WHEN :'got' = :'ls' AND NOT EXISTS (SELECT 1 FROM voxbazaar.session_for_refresh(:'t0')) THEN 'ok: current token maps to its session; the rotated one maps to nothing' ELSE vbx_test.fail('session_for_refresh mapping') END AS check;
SELECT voxbazaar.logout_session(:'t1');
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM voxbazaar.session_for_refresh(:'t1')) THEN 'ok: nothing after logout' ELSE vbx_test.fail('nothing after logout') END AS check;
ROLLBACK;
