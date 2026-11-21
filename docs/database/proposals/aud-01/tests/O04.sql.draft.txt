-- O04 | stage=AB | role=vb_app | expect=error (users_password_hash_format) | A non-argon2id password hash is rejected
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name) VALUES ('x','x@example.test','hunter2','X');
ROLLBACK;
