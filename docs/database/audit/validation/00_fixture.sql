-- Minimal synthetic fixture for the validation suite. Run ONCE as vb_app on a fresh, disposable database
-- that has migrations 0001-0007 applied, BEFORE 0008-0013 (since 0010 vb_app cannot insert users or shops directly):
--   build-local-replica.sh 0007; this fixture; build-local-replica.sh --continue. Never run against Supabase.
-- The password hashes are synthetic strings in Argon2id format (0008 accepts only that format); none is a usable hash.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name, role, staff_role, shop_id) VALUES
  ('val_buyer',  'val-buyer@example.test',  '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$Zml4dHVyZQ', 'Validation Buyer',  'buyer',  NULL, NULL),
  ('val_seller_a','val-seller-a@example.test','$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$Zml4dHVyZQ','Validation Seller A','seller', NULL, 'val_shop_a'),
  ('val_seller_b','val-seller-b@example.test','$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$Zml4dHVyZQ','Validation Seller B','seller', NULL, 'val_shop_b');
INSERT INTO categories (slug, name, image, position) VALUES ('val-cat', 'Validation', '', 0);
INSERT INTO shops (id, slug, owner_id, name, tagline, story, category, city, state, brand_color, logo, cover, status, shipping, policies) VALUES
  ('val_shop_a','val-shop-a','val_seller_a','Val Shop A','','','Ceramics','Asheville','NC','#2F5D8C','','','approved',
   '{"flatRateCents":600,"freeOverCents":7500,"pickup":true,"processingDays":[2,4]}','{}'),
  ('val_shop_b','val-shop-b','val_seller_b','Val Shop B','','','Woodwork','Burlington','VT','#3F6B45','','','approved',
   '{"flatRateCents":900,"freeOverCents":null,"pickup":false,"processingDays":[3,6]}','{}');
INSERT INTO products (id, slug, shop_id, title, category, price_cents, stock, status) VALUES
  ('val_p_a1','val-p-a1','val_shop_a','Mug','val-cat',2800,10,'published'),
  ('val_p_last','val-p-last','val_shop_a','Last Vase','val-cat',4200,1,'published'),
  ('val_p_b1','val-p-b1','val_shop_b','Spoon','val-cat',3600,5,'published');
COMMIT;
