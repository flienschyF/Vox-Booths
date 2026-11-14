-- K03 | stage=AB | role=vb_app | expect=ok | Logout with the current token ends the session
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT voxbazaar.logout_session(:'t0') AS out \gset
SELECT CASE WHEN :'out' = 't' THEN 'ok: logged out' ELSE vbx_test.fail('logged out') END AS check;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: session ended' ELSE vbx_test.fail('session ended') END AS check;
ROLLBACK;
