-- W05 | stage=AB | role=vb_app | expect=ok | Support disables a seller with a reason; sessions revoked, reason audited (owner policy)
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ('rt_w05', 'aud_seller_a', 'w05', now() + interval '1 day');
SELECT session_token AS sp FROM voxbazaar.open_staff_session('aud_support', vbx_test.code('aud_support', 1)) \gset
SELECT status FROM voxbazaar.set_user_status(:'sp', 'aud_seller_a', 'disabled', 'counterfeit listings reported') \gset
SELECT CASE WHEN :'status' = 'disabled' THEN 'ok: seller disabled' ELSE vbx_test.fail('seller disabled') END AS check;
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM refresh_tokens WHERE user_id = 'aud_seller_a' AND revoked_at IS NULL) THEN 'ok: seller sessions revoked' ELSE vbx_test.fail('seller sessions revoked') END AS check;
SELECT CASE WHEN EXISTS (SELECT 1 FROM audit_log WHERE actor = 'aud-support@example.test' AND action LIKE 'User aud-seller-a@% (seller): status disabled. Reason: counterfeit listings reported') THEN 'ok: reason audited' ELSE vbx_test.fail('reason audited') END AS check;
ROLLBACK;
