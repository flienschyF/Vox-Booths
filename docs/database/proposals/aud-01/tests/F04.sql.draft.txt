-- F04 | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | A seller cannot take a second shop
-- Runs in its own transaction and is rolled back.
BEGIN;
SELECT voxbazaar.become_seller('aud_seller_a', 'aud_shop_a');
ROLLBACK;
