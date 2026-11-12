-- C03 | stage=A | role=vb_app | expect=ok | Legacy staff INSERT (role admin + staff_role) still works after 0008a
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name, role, staff_role) VALUES ('aud_c03','c03@example.test','$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA','C03','admin','support');
ROLLBACK;
