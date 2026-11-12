-- K14 | stage=AB | role=vb_app | expect=ok | A random string never refreshes or logs anything out
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(repeat('f', 64)) \gset
SELECT CASE WHEN :n = 0 THEN 'ok: no rotation' ELSE vbx_test.fail('no rotation') END AS check;
SELECT voxbazaar.logout_session(repeat('f', 64)) AS out \gset
SELECT CASE WHEN :'out' = 'f' THEN 'ok: no logout' ELSE vbx_test.fail('no logout') END AS check;
ROLLBACK;
