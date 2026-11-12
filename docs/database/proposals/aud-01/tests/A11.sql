-- A11 | role=vb_app | expect=error (VBX_IS_SELLER) | A seller account cannot become staff
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.set_staff_role('aud_super_1', 'aud_seller_a', 'support');
ROLLBACK;
