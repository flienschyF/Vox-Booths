-- K15 | stage=AB | role=vb_app | expect=ok | Access tokens end at logout: the sid validates before and fails immediately after
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_login_session('aud_buyer', vbx_test.pw('aud_buyer')) \gset
SELECT count(*) AS before FROM voxbazaar.validate_access_session(:'t0_sid', 'aud_buyer') \gset
SELECT voxbazaar.logout_session(:'t0');
SELECT count(*) AS after FROM voxbazaar.validate_access_session(:'t0_sid', 'aud_buyer') \gset
SELECT CASE WHEN :before = 1 AND :after = 0 THEN 'ok: valid before, invalid after' ELSE vbx_test.fail('valid before, invalid after') END AS check;
ROLLBACK;
