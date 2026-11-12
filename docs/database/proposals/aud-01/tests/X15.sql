-- X15 | stage=AB | role=vb_app | expect=error (permission denied) | vb_app cannot insert a staff session
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO voxbazaar.staff_sessions (user_id, token_hash, expires_at) VALUES ('aud_super_1', 'h', now() + interval '1 hour');
ROLLBACK;
