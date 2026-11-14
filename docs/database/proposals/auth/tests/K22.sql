-- K22 | stage=AB | role=vb_app | expect=ok | A legitimate refresh keeps the same sid valid and returns the current role
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_id AS t0_sid, refresh_token AS t0 FROM voxbazaar.issue_login_session('aud_seller_a', vbx_test.pw('aud_seller_a')) \gset
SELECT refresh_token AS t1 FROM voxbazaar.rotate_login_session(:'t0') \gset
SELECT role, shop_id FROM voxbazaar.validate_access_session(:'t0_sid', 'aud_seller_a') \gset
SELECT CASE WHEN :'role' = 'seller' AND :'shop_id' = 'aud_shop_a' THEN 'ok: still valid, role and shop returned' ELSE vbx_test.fail('still valid, role and shop returned') END AS check;
ROLLBACK;
