-- F06 | stage=AB | role=vb_app | expect=error (VBX_NOT_ELIGIBLE) | A disabled account cannot become a seller
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state) VALUES ('aud_shop_f06','aud-shop-f06','aud_buyer_off','F06','Glass','Richmond','VA');
SELECT voxbazaar.become_seller('aud_buyer_off', 'aud_shop_f06');
ROLLBACK;
