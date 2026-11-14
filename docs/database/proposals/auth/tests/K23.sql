-- K23 | stage=AB | role=vb_migrator | expect=ok | The session cap ends the access tokens of the session it revokes
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_id AS first_sid, refresh_token AS first FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT session_id AS x_sid, refresh_token AS x FROM voxbazaar.issue_login_session('aud_seller_b', vbx_test.pw('aud_seller_b')) \gset
SELECT count(*) AS v FROM voxbazaar.validate_access_session(:'first_sid', 'aud_seller_b') \gset
SELECT CASE WHEN :v = 0 THEN 'ok: capped sid invalid' ELSE vbx_test.fail('capped sid invalid') END AS check;
ROLLBACK;
