-- P13 | stage=B | role=vb_app | expect=error (permission denied) | After 0010 vb_app cannot create a shop that is already approved or featured
-- Runs in its own transaction and is rolled back.
BEGIN;
INSERT INTO shops (id, slug, owner_id, name, category, city, state, status) VALUES ('aud_shop_p13', 'aud-shop-p13', 'aud_applicant', 'P13', 'Ceramics', 'Asheville', 'NC', 'approved');
ROLLBACK;
