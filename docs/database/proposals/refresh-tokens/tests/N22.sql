-- N22 | stage=AB | role=vb_migrator | expect=ok | At most 20 active sessions per account; the oldest are revoked
-- Runs in its own transaction and is rolled back.
BEGIN;
SET LOCAL ROLE vb_owner;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n22', 'aud_n22@example.test', 'Test aud_n22', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT outcome, coalesce(session_token, '') AS tok FROM voxbazaar.login_with_password('aud_n22@example.test', 'Correct-horse-9') \gset
SELECT CASE WHEN (SELECT count(*) FROM refresh_tokens WHERE user_id = 'aud_n22' AND revoked_at IS NULL) = 20 THEN 'ok: capped at 20' ELSE vbx_test.fail('capped at 20') END AS check;
ROLLBACK;
