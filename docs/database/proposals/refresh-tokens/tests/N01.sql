-- N01 | stage=AB | role=vb_app | expect=ok | Registration returns a session; rotation replaces it; the old token no longer works
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS tok FROM voxbazaar.register_account('aud_n01', 'aud_n01@example.test', 'Test aud_n01', 'Correct-horse-9', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA') \gset
SELECT session_token AS tok2 FROM voxbazaar.rotate_login_session(:'tok') \gset
SELECT count(*) AS n FROM voxbazaar.rotate_login_session(:'tok') \gset
SELECT CASE WHEN :n = 0 AND length(:'tok2') = 64 THEN 'ok: rotated once, old token dead' ELSE vbx_test.fail('rotated once, old token dead') END AS check;
ROLLBACK;
