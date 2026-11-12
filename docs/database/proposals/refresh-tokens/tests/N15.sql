-- N15 | stage=AB | role=vb_migrator | expect=ok | At most 3 reset links per account per hour; a new link revokes the previous one
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n15', 'aud_n15@example.test', 'Test aud_n15', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT voxbazaar.request_password_reset('aud_n15@example.test');
SELECT voxbazaar.request_password_reset('aud_n15@example.test');
SELECT voxbazaar.request_password_reset('aud_n15@example.test');
SELECT voxbazaar.request_password_reset('aud_n15@example.test');
SELECT voxbazaar.request_password_reset('aud_n15@example.test');
SELECT CASE WHEN (SELECT count(*) FROM mail_outbox WHERE to_email = 'aud_n15@example.test') = 3 AND (SELECT count(*) FROM password_resets WHERE user_id = 'aud_n15' AND revoked_at IS NULL AND used_at IS NULL) = 1 THEN 'ok: 3 links, 1 live' ELSE vbx_test.fail('3 links, 1 live') END AS check;
ROLLBACK;
