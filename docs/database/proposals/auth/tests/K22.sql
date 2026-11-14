-- K22 | stage=AB | role=vb_app | expect=ok | A legitimate refresh keeps the same sid valid and returns the same session id
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_verified_login('aud_seller_a', vbx_test.pw('aud_seller_a')) \gset
SELECT refresh_token AS t1, session_id AS t1_sid FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT CASE WHEN :'t1_sid' = :'t0_sid' AND voxbazaar.auth_session_active('aud_seller_a', :'t0_sid') THEN 'ok: same sid, still valid' ELSE vbx_test.fail('same sid, still valid') END AS check;
ROLLBACK;
