-- E08 | stage=AB | role=vb_migrator | expect=ok | At most 3 links per hour; only the newest works; a legitimate first request always succeeds
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT voxbazaar.request_password_reset('aud-buyer@example.test');
SELECT CASE WHEN (SELECT count(*) FROM mail_outbox WHERE to_email = 'aud-buyer@example.test') = 3 AND (SELECT count(*) FROM password_resets WHERE user_id = 'aud_buyer' AND revoked_at IS NULL AND used_at IS NULL) = 1 THEN 'ok: 3 queued, 1 live' ELSE vbx_test.fail('3 queued, 1 live') END AS check;
ROLLBACK;
