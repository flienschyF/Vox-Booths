-- K09 | stage=AB | role=vb_migrator | expect=ok | Session cap: the 21st sign-in revokes the oldest session; the newest works
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS first_sid, refresh_token AS first FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_verified_login('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT CASE WHEN (SELECT count(*) FROM login_sessions WHERE user_id = 'aud_seller_b' AND revoked_at IS NULL) = 20 THEN 'ok: 20 active' ELSE vbx_test.fail('20 active') END AS check;
SELECT CASE WHEN (SELECT revoked_reason FROM login_sessions WHERE id = :'first_sid') = 'session_cap' THEN 'ok: oldest capped' ELSE vbx_test.fail('oldest capped') END AS check;
SELECT refresh_token AS y FROM voxbazaar.rotate_login_session(:'x') \gset
SELECT CASE WHEN length(:'y') = 64 THEN 'ok: newest works' ELSE vbx_test.fail('newest works') END AS check;
ROLLBACK;
