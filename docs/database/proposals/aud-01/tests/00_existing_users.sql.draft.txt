-- Synthetic accounts written with TODAY's privileges (before 0008), as vb_app. Loaded once on a fresh replica so the
-- 0008 draft is applied over existing data, as it would be on a populated database.
BEGIN;
INSERT INTO users (id, email, password_hash, full_name, role, staff_role, status, shop_id) VALUES
  ('aud_buyer',     'aud-buyer@example.test',     '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Buyer',      'buyer',  NULL,          'active',   NULL),
  ('aud_buyer_off', 'aud-buyer-off@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Disabled',   'buyer',  NULL,          'disabled', NULL),
  ('aud_applicant', 'aud-applicant@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Applicant',  'buyer',  NULL,          'active',   NULL),
  ('aud_seller_a',  'aud-seller-a@example.test',  '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Seller A',   'seller', NULL,          'active',   'aud_shop_a'),
  ('aud_seller_b',  'aud-seller-b@example.test',  '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Seller B',   'seller', NULL,          'active',   'aud_shop_b'),
  ('aud_super_1',   'aud-super-1@example.test',   '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Super 1',    'admin',  'super_admin', 'active',   NULL),
  ('aud_super_2',   'aud-super-2@example.test',   '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Super 2',    'admin',  'super_admin', 'active',   NULL),
  ('aud_super_off', 'aud-super-off@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Super Off',  'admin',  'super_admin', 'disabled', NULL),
  ('aud_support',   'aud-support@example.test',   '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Support',    'admin',  'support',     'active',   NULL),
  ('aud_moderator', 'aud-moderator@example.test', '$argon2id$v=19$m=65536,t=2,p=1$c3ludGhldGlj$c3ludGhldGljaGFzaA', 'Aud Moderator',  'admin',  'moderator',   'active',   NULL);
INSERT INTO shops (id, slug, owner_id, name, category, city, state, status) VALUES
  ('aud_shop_a', 'aud-shop-a', 'aud_seller_a', 'Aud Shop A', 'Ceramics', 'Asheville', 'NC', 'approved'),
  ('aud_shop_b', 'aud-shop-b', 'aud_seller_b', 'Aud Shop B', 'Woodwork', 'Burlington', 'VT', 'approved');
INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES
  ('rt_aud_buyer', 'aud_buyer', 'aud-rt-hash', now() + interval '30 days'),
  ('rt_aud_mod',   'aud_moderator', 'aud-rt-mod', now() + interval '30 days');
COMMIT;
