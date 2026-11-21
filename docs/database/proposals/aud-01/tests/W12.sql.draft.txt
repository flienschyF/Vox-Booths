-- W12 | stage=AB | role=vb_app | expect=error (VBX_IS_SELLER) | A seller account cannot become staff
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT session_token AS su FROM voxbazaar.open_staff_session(vbx_test.login('aud_super_1'), 'aud_super_1', vbx_test.code('aud_super_1', 1)) \gset
SELECT * FROM voxbazaar.set_staff_role(:'su', 'aud_seller_a', 'support', 'seller to staff');
ROLLBACK;
