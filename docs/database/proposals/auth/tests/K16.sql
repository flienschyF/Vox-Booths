-- K16 | stage=AB | role=vb_app | expect=ok | Inside the 10-second window nothing restores a logged-out session: neither the old nor the new token, nor the sid
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_login_session('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT voxbazaar.logout_session(:'t1');
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: old token within 10 s: nothing' ELSE vbx_test.fail('old token within 10 s: nothing') END AS check;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t1') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: new token: nothing' ELSE vbx_test.fail('new token: nothing') END AS check;
SELECT count(*) AS v FROM voxbazaar.validate_access_session(:'t0_sid', 'aud_buyer') \gset
SELECT CASE WHEN :v = 0 THEN 'ok: sid invalid' ELSE vbx_test.fail('sid invalid') END AS check;
ROLLBACK;
