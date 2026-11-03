-- Runs as vb_owner after separately reviewed role/schema bootstrap.
-- No RLS is enabled: custom REST authorization remains the tenant/ownership boundary.
REVOKE ALL ON SCHEMA voxbazaar FROM PUBLIC, vb_app;
REVOKE ALL ON ALL TABLES IN SCHEMA voxbazaar FROM PUBLIC, vb_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA voxbazaar FROM PUBLIC, vb_app;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA voxbazaar FROM PUBLIC, vb_app;
ALTER DEFAULT PRIVILEGES FOR ROLE vb_owner IN SCHEMA voxbazaar REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE vb_owner IN SCHEMA voxbazaar REVOKE ALL ON SEQUENCES FROM PUBLIC;
-- Function EXECUTE is granted by default globally, so revoke it at the creator-role level.
ALTER DEFAULT PRIVILEGES FOR ROLE vb_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

GRANT USAGE ON SCHEMA voxbazaar TO vb_app;
GRANT SELECT, INSERT ON voxbazaar.users, voxbazaar.refresh_tokens, voxbazaar.categories,
  voxbazaar.shops, voxbazaar.products, voxbazaar.orders, voxbazaar.vendor_orders,
  voxbazaar.threads, voxbazaar.reviews, voxbazaar.reports, voxbazaar.verifications,
  voxbazaar.payout_accounts, voxbazaar.settings TO vb_app;
GRANT UPDATE (password_hash, full_name, role, staff_role, status, shop_id) ON voxbazaar.users TO vb_app;
GRANT UPDATE (revoked_at) ON voxbazaar.refresh_tokens TO vb_app;
GRANT UPDATE (name, image, position, active) ON voxbazaar.categories TO vb_app;
GRANT UPDATE (slug, name, tagline, story, category, city, state, brand_color, logo, cover,
  instagram, website, status, status_reason, founding, featured, shipping, policies) ON voxbazaar.shops TO vb_app;
GRANT UPDATE (title, category, description, materials, price_cents, sale_price_cents, stock, tags,
  images, video_url, variants, personalization, processing_days, weight_oz, dimensions,
  status, moderation_reason, featured, updated_at) ON voxbazaar.products TO vb_app;
GRANT DELETE ON voxbazaar.products TO vb_app;
GRANT UPDATE (payment) ON voxbazaar.orders TO vb_app;
GRANT UPDATE (status, carrier, tracking, history) ON voxbazaar.vendor_orders TO vb_app;
GRANT UPDATE (messages, updated_at) ON voxbazaar.threads TO vb_app;
GRANT UPDATE (reply, status) ON voxbazaar.reviews TO vb_app;
GRANT UPDATE (status, note) ON voxbazaar.reports TO vb_app;
GRANT UPDATE (status, data, submitted_at) ON voxbazaar.verifications TO vb_app;
GRANT UPDATE (status, stripe_account_id) ON voxbazaar.payout_accounts TO vb_app;
GRANT UPDATE (value) ON voxbazaar.settings TO vb_app;

GRANT SELECT, INSERT ON voxbazaar.refunds TO vb_app;
GRANT SELECT ON voxbazaar.audit_log TO vb_app;
GRANT INSERT (actor, action) ON voxbazaar.audit_log TO vb_app;
GRANT USAGE ON SEQUENCE voxbazaar.audit_log_id_seq TO vb_app;
GRANT SELECT, INSERT ON voxbazaar.stripe_webhook_events, voxbazaar.seller_transfer_operations TO vb_app;
GRANT UPDATE (outcome) ON voxbazaar.stripe_webhook_events TO vb_app;
GRANT UPDATE (state, attempt_count, lease_expires_at, last_error_code, stripe_transfer_id,
  completed_at, updated_at) ON voxbazaar.seller_transfer_operations TO vb_app;
GRANT SELECT ON voxbazaar.schema_migrations TO vb_app;
-- History is read-only for seed/integration readiness checks; no runtime DDL, TRUNCATE, audit/refund UPDATE, or financial DELETE.
-- No blanket default runtime grants: future tables require explicit reviewed permissions.
