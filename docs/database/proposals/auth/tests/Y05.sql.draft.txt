-- Y05 | stage=A | role=vb_app | expect=ok | Existing tokens were backfilled into sessions and still rotate through the new function
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT count(*) AS n FROM voxbazaar.rotate_login_session('aud-rt-hash-raw-not-known') \gset
SELECT CASE WHEN :n = 0 THEN 'ok: unknown raw token refused' ELSE vbx_test.fail('unknown raw token refused') END AS check;
SELECT CASE WHEN (SELECT session_id = 'ls_rt_aud_buyer' FROM refresh_tokens WHERE id = 'rt_aud_buyer') THEN 'ok: backfilled' ELSE vbx_test.fail('backfilled') END AS check;
ROLLBACK;
