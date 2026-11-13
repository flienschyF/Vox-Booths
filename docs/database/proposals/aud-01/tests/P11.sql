-- P11 | stage=B | role=vb_app | expect=error (permission denied) | After 0010 vb_app cannot change a shop's review status directly
-- Runs in its own transaction and is rolled back.
BEGIN;
UPDATE shops SET status = 'approved', status_reason = '' WHERE id = 'aud_shop_b';
ROLLBACK;
