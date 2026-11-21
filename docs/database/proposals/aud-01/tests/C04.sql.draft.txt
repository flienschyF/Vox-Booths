-- C04 | stage=A | role=vb_app | expect=ok | Legacy status UPDATE still works after 0008a
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE users SET status = 'disabled' WHERE id = 'aud_buyer';
ROLLBACK;
