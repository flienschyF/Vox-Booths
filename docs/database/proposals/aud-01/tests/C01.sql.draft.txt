-- C01 | stage=A | role=vb_app | expect=ok | Legacy register INSERT still works after 0008a
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name) VALUES ('aud_c01', 'c01@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'New Person');
ROLLBACK;
