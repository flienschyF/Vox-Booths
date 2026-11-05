-- Additive constraints only. Invalid existing data fails the transaction; no repair/backfill.
ALTER TABLE voxbazaar.users ADD CONSTRAINT users_shop_fk
  FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE voxbazaar.shops ADD CONSTRAINT shops_one_owner UNIQUE (owner_id);
ALTER TABLE voxbazaar.products ADD CONSTRAINT products_stock_nonnegative CHECK (stock IS NULL OR stock >= 0);
ALTER TABLE voxbazaar.products ADD CONSTRAINT products_sale_price_valid
  CHECK (sale_price_cents IS NULL OR (sale_price_cents >= 100 AND sale_price_cents < price_cents));
ALTER TABLE voxbazaar.orders ADD CONSTRAINT orders_totals_valid CHECK (
  items_cents >= 0 AND shipping_cents >= 0 AND tax_cents >= 0 AND total_cents > 0
  AND total_cents::bigint = items_cents::bigint + shipping_cents + tax_cents);
ALTER TABLE voxbazaar.vendor_orders ADD CONSTRAINT vendor_order_totals_valid CHECK (
  subtotal_cents >= 0 AND shipping_cents >= 0 AND tax_cents >= 0 AND platform_fee_cents >= 0 AND payout_cents >= 0
  AND payout_cents::bigint + platform_fee_cents = subtotal_cents::bigint + shipping_cents);
ALTER TABLE voxbazaar.vendor_orders ADD CONSTRAINT vendor_order_status_valid CHECK (status IN (
  'awaiting_shipment','shipped','delivered','preparing_pickup','ready_for_pickup','picked_up',
  'cancelled','refunded','partially_refunded'));
ALTER TABLE voxbazaar.vendor_orders ADD CONSTRAINT vendor_order_parent_pair UNIQUE (id, order_id);
ALTER TABLE voxbazaar.vendor_orders ADD CONSTRAINT vendor_order_one_shop UNIQUE (order_id, shop_id);
ALTER TABLE voxbazaar.vendor_orders ADD CONSTRAINT vendor_order_items_array CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) > 0);
ALTER TABLE voxbazaar.vendor_orders ADD CONSTRAINT vendor_order_history_array CHECK (jsonb_typeof(history) = 'array');
ALTER TABLE voxbazaar.refunds ADD CONSTRAINT refunds_positive CHECK (amount_cents > 0);
ALTER TABLE voxbazaar.refunds ADD CONSTRAINT refund_vendor_parent_fk
  FOREIGN KEY (vendor_order_id, order_id) REFERENCES voxbazaar.vendor_orders(id, order_id);
ALTER TABLE voxbazaar.threads ADD CONSTRAINT thread_messages_array CHECK (jsonb_typeof(messages) = 'array');
ALTER TABLE voxbazaar.orders ADD CONSTRAINT order_payment_object CHECK (jsonb_typeof(payment) = 'object');
ALTER TABLE voxbazaar.refresh_tokens ADD CONSTRAINT refresh_expiry_valid CHECK (expires_at > created_at);

CREATE UNIQUE INDEX orders_stripe_intent_unique ON voxbazaar.orders ((payment->>'intentId'))
  WHERE payment->>'provider' = 'stripe' AND payment->>'intentId' IS NOT NULL;
CREATE UNIQUE INDEX payout_stripe_account_unique ON voxbazaar.payout_accounts (stripe_account_id) WHERE stripe_account_id IS NOT NULL;
CREATE UNIQUE INDEX refunds_provider_ref_unique ON voxbazaar.refunds (provider_ref) WHERE provider_ref <> '';
CREATE INDEX orders_buyer_created_idx ON voxbazaar.orders (buyer_id, created_at DESC);
CREATE INDEX orders_pending_refund_idx ON voxbazaar.orders (created_at) WHERE payment->'pendingRefund' IS NOT NULL;
CREATE INDEX vendor_orders_parent_idx ON voxbazaar.vendor_orders (order_id);
CREATE INDEX refunds_vendor_idx ON voxbazaar.refunds (vendor_order_id);
CREATE INDEX refunds_order_idx ON voxbazaar.refunds (order_id);
CREATE INDEX refresh_tokens_user_idx ON voxbazaar.refresh_tokens (user_id);
CREATE INDEX refresh_tokens_expiry_idx ON voxbazaar.refresh_tokens (expires_at) WHERE revoked_at IS NULL;
CREATE INDEX threads_shop_updated_idx ON voxbazaar.threads (shop_id, updated_at DESC);
CREATE INDEX threads_buyer_updated_idx ON voxbazaar.threads ((messages->0->>'buyerUserId'), updated_at DESC);
CREATE INDEX reviews_shop_created_idx ON voxbazaar.reviews (shop_id, created_at DESC);
CREATE INDEX reviews_product_created_idx ON voxbazaar.reviews (product_id, created_at DESC);
CREATE INDEX audit_log_at_idx ON voxbazaar.audit_log (at DESC);
