-- P09 | role=vb_app | expect=ok | Registration still works and always creates an active buyer
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name) VALUES ('aud_new', 'new@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'New Person');
DO $$ BEGIN IF NOT ((SELECT role = 'buyer' AND staff_role IS NULL AND shop_id IS NULL AND status = 'active' FROM users WHERE id = 'aud_new')) THEN RAISE EXCEPTION 'CHECK FAILED: new user is not a plain buyer'; END IF; END $$;
ROLLBACK;
