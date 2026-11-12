-- F03 | stage=AB | role=vb_app | expect=error (VBX_FORBIDDEN) | Cannot become seller of someone else's shop
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.become_seller('aud_applicant', 'aud_shop_a');
ROLLBACK;
