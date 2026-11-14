-- F05 | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | Staff cannot become sellers
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state) VALUES ('aud_shop_f05','aud-shop-f05','aud_support','F05','Glass','Richmond','VA');
SELECT voxbazaar.become_seller('aud_support', 'aud_shop_f05');
ROLLBACK;
