-- P08 | stage=B | role=vb_app | expect=error (permission denied) | INSERT with shop_id is denied
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name, shop_id) VALUES ('x','x@example.test','$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA','X','aud_shop_a');
ROLLBACK;
