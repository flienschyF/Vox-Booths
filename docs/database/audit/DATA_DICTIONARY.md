# VoxBazaar data dictionary

Schema `voxbazaar`, migrations 0001-0007. Generated from the database catalog; descriptions are hand-written. Money is always integer cents. Row-level security is disabled by design; the API (`vb_app`) is the authorization boundary.

`vb_app` column: **S** select, **I** insert, **U** update (column-level grants from `0004_runtime_privileges.sql`).

## Tables

- **Identity & access**: [`users`](#users), [`refresh_tokens`](#refresh_tokens)
- **Catalog**: [`categories`](#categories), [`shops`](#shops), [`products`](#products)
- **Orders**: [`orders`](#orders), [`vendor_orders`](#vendor_orders), [`order_items`](#order_items), [`order_status_history`](#order_status_history), [`refunds`](#refunds)
- **Payments & payouts**: [`stripe_webhook_events`](#stripe_webhook_events), [`seller_transfer_operations`](#seller_transfer_operations), [`payout_accounts`](#payout_accounts)
- **Trust & community**: [`verifications`](#verifications), [`threads`](#threads), [`reviews`](#reviews), [`reports`](#reports)
- **Platform**: [`settings`](#settings), [`audit_log`](#audit_log), [`schema_migrations`](#schema_migrations)

## Identity & access

### users

Accounts for buyers, sellers and staff. `role` + `staff_role` drive authorization; `shop_id` links a seller to the one shop they own (there is no shop-staff model).

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `email` | text | no |  | SI |
| `password_hash` | text | no |  | SIU |
| `full_name` | text | no |  | SIU |
| `role` | text | no | `'buyer'::text` | SIU |
| `staff_role` | text | yes |  | SIU |
| `status` | text | no | `'active'::text` | SIU |
| `shop_id` | text | yes |  | SIU |
| `created_at` | timestamp with time zone | no | `now()` | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `users_role_check` | check | `CHECK ((role = ANY (ARRAY['buyer'::text, 'seller'::text, 'admin'::text])))` |
| `users_staff_role_check` | check | `CHECK ((staff_role = ANY (ARRAY['super_admin'::text, 'support'::text, 'moderator'::text])))` |
| `users_status_check` | check | `CHECK ((status = ANY (ARRAY['active'::text, 'disabled'::text])))` |
| `users_shop_fk` | foreign key | `FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id) DEFERRABLE INITIALLY DEFERRED` **(no covering index)** |
| `users_pkey` | primary key | `PRIMARY KEY (id)` |
| `users_email_key` | unique | `UNIQUE (email)` |

Indexes:

- `CREATE UNIQUE INDEX users_pkey ON voxbazaar.users USING btree (id)`
- `CREATE UNIQUE INDEX users_email_key ON voxbazaar.users USING btree (email)`

### refresh_tokens

Server-side refresh token records (hashed), with expiry and revocation.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `user_id` | text | no |  | SI |
| `token_hash` | text | no |  | SI |
| `expires_at` | timestamp with time zone | no |  | SI |
| `revoked_at` | timestamp with time zone | yes |  | SIU |
| `created_at` | timestamp with time zone | no | `now()` | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `refresh_expiry_valid` | check | `CHECK ((expires_at > created_at))` |
| `refresh_tokens_user_id_fkey` | foreign key | `FOREIGN KEY (user_id) REFERENCES voxbazaar.users(id) ON DELETE CASCADE` |
| `refresh_tokens_pkey` | primary key | `PRIMARY KEY (id)` |
| `refresh_tokens_token_hash_key` | unique | `UNIQUE (token_hash)` |

Indexes:

- `CREATE UNIQUE INDEX refresh_tokens_pkey ON voxbazaar.refresh_tokens USING btree (id)`
- `CREATE UNIQUE INDEX refresh_tokens_token_hash_key ON voxbazaar.refresh_tokens USING btree (token_hash)`
- `CREATE INDEX refresh_tokens_user_idx ON voxbazaar.refresh_tokens USING btree (user_id)`
- `CREATE INDEX refresh_tokens_expiry_idx ON voxbazaar.refresh_tokens USING btree (expires_at) WHERE (revoked_at IS NULL)`

## Catalog

### categories

Marketplace categories; `slug` is the natural key referenced by products.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `slug` | text | no |  | SI |
| `name` | text | no |  | SIU |
| `image` | text | no | `''::text` | SIU |
| `position` | integer | no | `0` | SIU |
| `active` | boolean | no | `true` | SIU |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `categories_pkey` | primary key | `PRIMARY KEY (slug)` |

Indexes:

- `CREATE UNIQUE INDEX categories_pkey ON voxbazaar.categories USING btree (slug)`

### shops

A seller's booth. Public location is city/state only (rule 7). One shop per owner.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `slug` | text | no |  | SIU |
| `owner_id` | text | no |  | SI |
| `name` | text | no |  | SIU |
| `tagline` | text | no | `''::text` | SIU |
| `story` | text | no | `''::text` | SIU |
| `category` | text | no | `''::text` | SIU |
| `city` | text | no |  | SIU |
| `state` | text | no |  | SIU |
| `brand_color` | text | no | `'#1B63E0'::text` | SIU |
| `logo` | text | no | `''::text` | SIU |
| `cover` | text | no | `''::text` | SIU |
| `instagram` | text | no | `''::text` | SIU |
| `website` | text | no | `''::text` | SIU |
| `status` | text | no | `'pending'::text` | SIU |
| `status_reason` | text | no | `''::text` | SIU |
| `founding` | boolean | no | `false` | SIU |
| `featured` | boolean | no | `false` | SIU |
| `shipping` | jsonb | no | `'{"pickup": false, "flatRateCents": 600, "freeOverCents": null, "processingDays": [2, 4]}'::jsonb` | SIU |
| `policies` | jsonb | no | `'{"returns": "Returns accepted within 30 days of delivery for unused items."}'::jsonb` | SIU |
| `created_at` | timestamp with time zone | no | `now()` | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `shops_status_check` | check | `CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'suspended'::text])))` |
| `shops_owner_id_fkey` | foreign key | `FOREIGN KEY (owner_id) REFERENCES voxbazaar.users(id)` |
| `shops_pkey` | primary key | `PRIMARY KEY (id)` |
| `shops_one_owner` | unique | `UNIQUE (owner_id)` |
| `shops_slug_key` | unique | `UNIQUE (slug)` |

Indexes:

- `CREATE UNIQUE INDEX shops_pkey ON voxbazaar.shops USING btree (id)`
- `CREATE UNIQUE INDEX shops_slug_key ON voxbazaar.shops USING btree (slug)`
- `CREATE UNIQUE INDEX shops_one_owner ON voxbazaar.shops USING btree (owner_id)`

### products

Listings. `stock` NULL = made to order; per-variant stock lives in `variants` JSON.

`vb_app` table privileges: DELETE, INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `slug` | text | no |  | SI |
| `shop_id` | text | no |  | SI |
| `title` | text | no |  | SIU |
| `category` | text | no |  | SIU |
| `description` | text | no | `''::text` | SIU |
| `materials` | text | no | `''::text` | SIU |
| `price_cents` | integer | no |  | SIU |
| `sale_price_cents` | integer | yes |  | SIU |
| `stock` | integer | yes |  | SIU |
| `tags` | text[] | no | `'{}'::text[]` | SIU |
| `images` | jsonb | no | `'[]'::jsonb` | SIU |
| `video_url` | text | no | `''::text` | SIU |
| `variants` | jsonb | yes |  | SIU |
| `personalization` | jsonb | yes |  | SIU |
| `processing_days` | jsonb | yes |  | SIU |
| `weight_oz` | numeric | yes |  | SIU |
| `dimensions` | text | no | `''::text` | SIU |
| `status` | text | no | `'draft'::text` | SIU |
| `moderation_reason` | text | no | `''::text` | SIU |
| `featured` | boolean | no | `false` | SIU |
| `created_at` | timestamp with time zone | no | `now()` | SI |
| `updated_at` | timestamp with time zone | no | `now()` | SIU |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `products_price_cents_check` | check | `CHECK ((price_cents >= 100))` |
| `products_sale_price_valid` | check | `CHECK (((sale_price_cents IS NULL) OR ((sale_price_cents >= 100) AND (sale_price_cents < price_cents))))` |
| `products_status_check` | check | `CHECK ((status = ANY (ARRAY['published'::text, 'draft'::text, 'removed'::text])))` |
| `products_stock_nonnegative` | check | `CHECK (((stock IS NULL) OR (stock >= 0)))` |
| `products_category_fkey` | foreign key | `FOREIGN KEY (category) REFERENCES voxbazaar.categories(slug)` **(no covering index)** |
| `products_shop_id_fkey` | foreign key | `FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id) ON DELETE CASCADE` |
| `products_pkey` | primary key | `PRIMARY KEY (id)` |
| `products_slug_key` | unique | `UNIQUE (slug)` |

Indexes:

- `CREATE UNIQUE INDEX products_pkey ON voxbazaar.products USING btree (id)`
- `CREATE UNIQUE INDEX products_slug_key ON voxbazaar.products USING btree (slug)`
- `CREATE INDEX products_shop_idx ON voxbazaar.products USING btree (shop_id)`
- `CREATE INDEX products_search_idx ON voxbazaar.products USING gin (to_tsvector('english'::regconfig, ((((title || ' '::text) || description) || ' '::text) || materials)))`

## Orders

### orders

Buyer checkout (parent of one vendor order per shop). Money in integer cents; `payment` JSON holds provider state.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `created_at` | timestamp with time zone | no | `now()` | SI |
| `buyer_id` | text | yes |  | SI |
| `email` | text | no |  | SI |
| `access_key` | text | no |  | SI |
| `contact` | jsonb | no |  | SI |
| `address` | jsonb | yes |  | SI |
| `items_cents` | integer | no |  | SI |
| `shipping_cents` | integer | no |  | SI |
| `tax_cents` | integer | no |  | SI |
| `total_cents` | integer | no |  | SI |
| `payment` | jsonb | no |  | SIU |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `order_payment_object` | check | `CHECK ((jsonb_typeof(payment) = 'object'::text))` |
| `orders_amounts_nonnegative` | check | `CHECK (((items_cents >= 0) AND (shipping_cents >= 0) AND (tax_cents >= 0)))` |
| `orders_payment_shape` | check | `CHECK ((((jsonb_typeof(payment) = 'object'::text) AND (jsonb_typeof((payment -> 'provider'::text)) = 'string'::text) AND (jsonb_typeof((payment -> 'status'::text)) = 'string'::text) AND ((payment ->> 'provider'::text) = ANY (ARRAY['none'::text, 'stripe'::text])) AND ((payment ->> 'status'::text) = ANY (ARRAY['requires_payment'::text, 'paid'::text, 'failed'::text])) AND (((payment ->> 'provider'::text) <> 'none'::text) OR ((payment ->> 'status'::text) = 'paid'::text))) IS TRUE))` |
| `orders_total_matches` | check | `CHECK (((total_cents)::bigint = (((items_cents)::bigint + shipping_cents) + tax_cents)))` |
| `orders_totals_valid` | check | `CHECK (((items_cents >= 0) AND (shipping_cents >= 0) AND (tax_cents >= 0) AND (total_cents > 0) AND ((total_cents)::bigint = (((items_cents)::bigint + shipping_cents) + tax_cents))))` |
| `orders_buyer_id_fkey` | foreign key | `FOREIGN KEY (buyer_id) REFERENCES voxbazaar.users(id)` |
| `orders_pkey` | primary key | `PRIMARY KEY (id)` |
| `orders_check_vendor_totals` | constraint trigger | `TRIGGER DEFERRABLE INITIALLY DEFERRED` |

Indexes:

- `CREATE UNIQUE INDEX orders_pkey ON voxbazaar.orders USING btree (id)`
- `CREATE UNIQUE INDEX orders_stripe_intent_unique ON voxbazaar.orders USING btree (((payment ->> 'intentId'::text))) WHERE (((payment ->> 'provider'::text) = 'stripe'::text) AND ((payment ->> 'intentId'::text) IS NOT NULL))`
- `CREATE INDEX orders_buyer_created_idx ON voxbazaar.orders USING btree (buyer_id, created_at DESC)`
- `CREATE INDEX orders_pending_refund_idx ON voxbazaar.orders USING btree (created_at) WHERE ((payment -> 'pendingRefund'::text) IS NOT NULL)`

Triggers:

- `CREATE CONSTRAINT TRIGGER orders_check_vendor_totals AFTER INSERT ON voxbazaar.orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION voxbazaar.orders_check_totals()`

### vendor_orders

Per-shop part of an order: items JSON (API source of truth), fees, payout, fulfilment status.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `order_id` | text | no |  | SI |
| `shop_id` | text | no |  | SI |
| `items` | jsonb | no |  | SI |
| `delivery` | text | no |  | SI |
| `processing_days` | jsonb | no |  | SI |
| `subtotal_cents` | integer | no |  | SI |
| `shipping_cents` | integer | no |  | SI |
| `tax_cents` | integer | no |  | SI |
| `platform_fee_cents` | integer | no |  | SI |
| `payout_cents` | integer | no |  | SI |
| `status` | text | no |  | SIU |
| `carrier` | text | no | `''::text` | SIU |
| `tracking` | text | no | `''::text` | SIU |
| `history` | jsonb | no | `'[]'::jsonb` | SIU |
| `created_at` | timestamp with time zone | no | `now()` | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `vendor_order_history_array` | check | `CHECK ((jsonb_typeof(history) = 'array'::text))` |
| `vendor_order_items_array` | check | `CHECK (((jsonb_typeof(items) = 'array'::text) AND (jsonb_array_length(items) > 0)))` |
| `vendor_order_status_valid` | check | `CHECK ((status = ANY (ARRAY['awaiting_shipment'::text, 'shipped'::text, 'delivered'::text, 'preparing_pickup'::text, 'ready_for_pickup'::text, 'picked_up'::text, 'cancelled'::text, 'refunded'::text, 'partially_refunded'::text])))` |
| `vendor_order_totals_valid` | check | `CHECK (((subtotal_cents >= 0) AND (shipping_cents >= 0) AND (tax_cents >= 0) AND (platform_fee_cents >= 0) AND (payout_cents >= 0) AND (((payout_cents)::bigint + platform_fee_cents) = ((subtotal_cents)::bigint + shipping_cents))))` |
| `vendor_orders_amounts_nonnegative` | check | `CHECK (((subtotal_cents >= 0) AND (shipping_cents >= 0) AND (tax_cents >= 0) AND (platform_fee_cents >= 0) AND (platform_fee_cents <= subtotal_cents)))` |
| `vendor_orders_delivery_check` | check | `CHECK ((delivery = ANY (ARRAY['ship'::text, 'pickup'::text])))` |
| `vendor_orders_payout_matches` | check | `CHECK (((payout_cents)::bigint = (((subtotal_cents)::bigint + shipping_cents) - platform_fee_cents)))` |
| `vendor_orders_status_known` | check | `CHECK ((status = ANY (ARRAY['awaiting_shipment'::text, 'shipped'::text, 'delivered'::text, 'preparing_pickup'::text, 'ready_for_pickup'::text, 'picked_up'::text, 'cancelled'::text, 'refunded'::text])))` |
| `vendor_orders_status_matches_delivery` | check | `CHECK ((((delivery = 'ship'::text) AND (status = ANY (ARRAY['awaiting_shipment'::text, 'shipped'::text, 'delivered'::text, 'cancelled'::text, 'refunded'::text]))) OR ((delivery = 'pickup'::text) AND (status = ANY (ARRAY['preparing_pickup'::text, 'ready_for_pickup'::text, 'picked_up'::text, 'cancelled'::text, 'refunded'::text])))))` |
| `vendor_orders_order_id_fkey` | foreign key | `FOREIGN KEY (order_id) REFERENCES voxbazaar.orders(id) ON DELETE CASCADE` |
| `vendor_orders_shop_id_fkey` | foreign key | `FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id)` |
| `vendor_orders_pkey` | primary key | `PRIMARY KEY (id)` |
| `vendor_orders_check_order_totals` | constraint trigger | `TRIGGER DEFERRABLE INITIALLY DEFERRED` |
| `vendor_order_one_shop` | unique | `UNIQUE (order_id, shop_id)` |
| `vendor_order_parent_pair` | unique | `UNIQUE (id, order_id)` |

Indexes:

- `CREATE UNIQUE INDEX vendor_orders_pkey ON voxbazaar.vendor_orders USING btree (id)`
- `CREATE INDEX vendor_orders_shop_idx ON voxbazaar.vendor_orders USING btree (shop_id)`
- `CREATE UNIQUE INDEX vendor_order_parent_pair ON voxbazaar.vendor_orders USING btree (id, order_id)`
- `CREATE UNIQUE INDEX vendor_order_one_shop ON voxbazaar.vendor_orders USING btree (order_id, shop_id)`
- `CREATE INDEX vendor_orders_parent_idx ON voxbazaar.vendor_orders USING btree (order_id)`

Triggers:

- `CREATE CONSTRAINT TRIGGER vendor_orders_check_order_totals AFTER INSERT ON voxbazaar.vendor_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION voxbazaar.orders_check_totals()`
- `CREATE TRIGGER vendor_orders_check_transition BEFORE UPDATE OF status ON voxbazaar.vendor_orders FOR EACH ROW EXECUTE FUNCTION voxbazaar.vendor_orders_check_transition()`
- `CREATE TRIGGER vendor_orders_derive_items AFTER INSERT ON voxbazaar.vendor_orders FOR EACH ROW EXECUTE FUNCTION voxbazaar.vendor_orders_derive_items()`
- `CREATE TRIGGER vendor_orders_record_status AFTER INSERT OR UPDATE OF status ON voxbazaar.vendor_orders FOR EACH ROW EXECUTE FUNCTION voxbazaar.vendor_orders_record_status()`

### order_items

Normalized copy of `vendor_orders.items`, written only by trigger; read-only for the API.

`vb_app` table privileges: SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | bigint | no | `identity` | S |
| `vendor_order_id` | text | no |  | S |
| `order_id` | text | no |  | S |
| `shop_id` | text | no |  | S |
| `line_no` | integer | no |  | S |
| `product_id` | text | no |  | S |
| `title` | text | no |  | S |
| `variant` | text | yes |  | S |
| `personalization` | text | yes |  | S |
| `quantity` | integer | no |  | S |
| `unit_cents` | integer | no |  | S |
| `line_cents` | integer | no |  | S |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `order_items_check` | check | `CHECK (((line_cents)::bigint = ((unit_cents)::bigint * quantity)))` |
| `order_items_line_no_check` | check | `CHECK ((line_no >= 1))` |
| `order_items_quantity_check` | check | `CHECK ((quantity > 0))` |
| `order_items_unit_cents_check` | check | `CHECK ((unit_cents >= 0))` |
| `order_items_order_id_fkey` | foreign key | `FOREIGN KEY (order_id) REFERENCES voxbazaar.orders(id) ON DELETE RESTRICT` |
| `order_items_product_id_fkey` | foreign key | `FOREIGN KEY (product_id) REFERENCES voxbazaar.products(id) ON DELETE RESTRICT` |
| `order_items_shop_id_fkey` | foreign key | `FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id)` **(no covering index)** |
| `order_items_vendor_order_id_fkey` | foreign key | `FOREIGN KEY (vendor_order_id) REFERENCES voxbazaar.vendor_orders(id) ON DELETE RESTRICT` |
| `order_items_pkey` | primary key | `PRIMARY KEY (id)` |
| `order_items_vendor_order_id_line_no_key` | unique | `UNIQUE (vendor_order_id, line_no)` |

Indexes:

- `CREATE UNIQUE INDEX order_items_pkey ON voxbazaar.order_items USING btree (id)`
- `CREATE UNIQUE INDEX order_items_vendor_order_id_line_no_key ON voxbazaar.order_items USING btree (vendor_order_id, line_no)`
- `CREATE INDEX order_items_order_idx ON voxbazaar.order_items USING btree (order_id)`
- `CREATE INDEX order_items_product_idx ON voxbazaar.order_items USING btree (product_id)`

### order_status_history

Append-only status history written by trigger on every vendor order status change.

`vb_app` table privileges: SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | bigint | no | `identity` | S |
| `vendor_order_id` | text | no |  | S |
| `order_id` | text | no |  | S |
| `from_status` | text | yes |  | S |
| `to_status` | text | no |  | S |
| `actor` | text | no |  | S |
| `actor_type` | text | no |  | S |
| `reason` | text | no | `''::text` | S |
| `carrier` | text | no | `''::text` | S |
| `tracking` | text | no | `''::text` | S |
| `recorded_at` | timestamp with time zone | no | `now()` | S |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `order_status_history_actor_check` | check | `CHECK (((length(actor) >= 1) AND (length(actor) <= 200)))` |
| `order_status_history_actor_type_check` | check | `CHECK ((actor_type = ANY (ARRAY['buyer'::text, 'seller'::text, 'staff'::text, 'system'::text, 'stripe'::text, 'migration'::text, 'unattributed'::text])))` |
| `order_status_history_check` | check | `CHECK ((from_status IS DISTINCT FROM to_status))` |
| `order_status_history_reason_check` | check | `CHECK ((length(reason) <= 500))` |
| `order_status_history_order_id_fkey` | foreign key | `FOREIGN KEY (order_id) REFERENCES voxbazaar.orders(id) ON DELETE RESTRICT` |
| `order_status_history_vendor_order_id_fkey` | foreign key | `FOREIGN KEY (vendor_order_id) REFERENCES voxbazaar.vendor_orders(id) ON DELETE RESTRICT` |
| `order_status_history_pkey` | primary key | `PRIMARY KEY (id)` |

Indexes:

- `CREATE UNIQUE INDEX order_status_history_pkey ON voxbazaar.order_status_history USING btree (id)`
- `CREATE INDEX order_status_history_vendor_idx ON voxbazaar.order_status_history USING btree (vendor_order_id, id)`
- `CREATE INDEX order_status_history_order_idx ON voxbazaar.order_status_history USING btree (order_id, id)`

### refunds

Refund ledger per vendor order; a trigger caps refunds at what was paid.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `order_id` | text | no |  | SI |
| `vendor_order_id` | text | no |  | SI |
| `amount_cents` | integer | no |  | SI |
| `reason` | text | no |  | SI |
| `actor` | text | no |  | SI |
| `provider_ref` | text | no | `''::text` | SI |
| `created_at` | timestamp with time zone | no | `now()` | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `refunds_actor_present` | check | `CHECK ((length(btrim(actor)) > 0))` |
| `refunds_amount_positive` | check | `CHECK ((amount_cents > 0))` |
| `refunds_positive` | check | `CHECK ((amount_cents > 0))` |
| `refund_vendor_parent_fk` | foreign key | `FOREIGN KEY (vendor_order_id, order_id) REFERENCES voxbazaar.vendor_orders(id, order_id)` **(no covering index)** |
| `refunds_order_id_fkey` | foreign key | `FOREIGN KEY (order_id) REFERENCES voxbazaar.orders(id)` |
| `refunds_vendor_order_id_fkey` | foreign key | `FOREIGN KEY (vendor_order_id) REFERENCES voxbazaar.vendor_orders(id)` |
| `refunds_pkey` | primary key | `PRIMARY KEY (id)` |

Indexes:

- `CREATE UNIQUE INDEX refunds_pkey ON voxbazaar.refunds USING btree (id)`
- `CREATE UNIQUE INDEX refunds_provider_ref_unique ON voxbazaar.refunds USING btree (provider_ref) WHERE (provider_ref <> ''::text)`
- `CREATE INDEX refunds_vendor_idx ON voxbazaar.refunds USING btree (vendor_order_id)`
- `CREATE INDEX refunds_order_idx ON voxbazaar.refunds USING btree (order_id)`

Triggers:

- `CREATE TRIGGER refunds_check_cap BEFORE INSERT ON voxbazaar.refunds FOR EACH ROW EXECUTE FUNCTION voxbazaar.refunds_check_cap()`

## Payments & payouts

### stripe_webhook_events

Receipts of processed Stripe webhook events (event id primary key, payload hash, outcome) used to ignore duplicates.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `event_id` | text | no |  | SI |
| `event_type` | text | no |  | SI |
| `object_id` | text | no |  | SI |
| `stripe_account_id` | text | yes |  | SI |
| `livemode` | boolean | no |  | SI |
| `payload_sha256` | character(64) | no |  | SI |
| `outcome` | text | no |  | SIU |
| `processed_at` | timestamp with time zone | no | `now()` | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `stripe_webhook_events_outcome_check` | check | `CHECK ((outcome = ANY (ARRAY['processed'::text, 'ignored'::text])))` |
| `stripe_webhook_events_payload_sha256_check` | check | `CHECK ((payload_sha256 ~ '^[a-f0-9]{64}$'::text))` |
| `stripe_webhook_events_pkey` | primary key | `PRIMARY KEY (event_id)` |

Indexes:

- `CREATE UNIQUE INDEX stripe_webhook_events_pkey ON voxbazaar.stripe_webhook_events USING btree (event_id)`
- `CREATE INDEX stripe_webhook_events_object_idx ON voxbazaar.stripe_webhook_events USING btree (object_id, event_type)`

### seller_transfer_operations

Durable Stripe Connect transfer receipts, one per vendor order, with lease/retry state.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `vendor_order_id` | text | no |  | SI |
| `idempotency_key` | text | no |  | SI |
| `amount_cents` | integer | no |  | SI |
| `currency` | text | no | `'USD'::text` | SI |
| `destination_account_id` | text | no |  | SI |
| `source_charge_id` | text | no |  | SI |
| `stripe_transfer_id` | text | yes |  | SIU |
| `state` | text | no | `'pending'::text` | SIU |
| `attempt_count` | integer | no | `0` | SIU |
| `lease_expires_at` | timestamp with time zone | yes |  | SIU |
| `last_error_code` | character varying(64) | yes |  | SIU |
| `created_at` | timestamp with time zone | no | `now()` | SI |
| `updated_at` | timestamp with time zone | no | `now()` | SIU |
| `completed_at` | timestamp with time zone | yes |  | SIU |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `seller_transfer_operations_amount_cents_check` | check | `CHECK ((amount_cents > 0))` |
| `seller_transfer_operations_attempt_count_check` | check | `CHECK ((attempt_count >= 0))` |
| `seller_transfer_operations_check` | check | `CHECK (((state = 'succeeded'::text) = (completed_at IS NOT NULL)))` |
| `seller_transfer_operations_check1` | check | `CHECK (((state <> 'succeeded'::text) OR (stripe_transfer_id IS NOT NULL)))` |
| `seller_transfer_operations_check2` | check | `CHECK (((state <> 'in_flight'::text) OR (lease_expires_at IS NOT NULL)))` |
| `seller_transfer_operations_currency_check` | check | `CHECK ((currency = 'USD'::text))` |
| `seller_transfer_operations_state_check` | check | `CHECK ((state = ANY (ARRAY['pending'::text, 'in_flight'::text, 'succeeded'::text, 'failed'::text, 'needs_reconciliation'::text])))` |
| `seller_transfer_operations_vendor_order_id_fkey` | foreign key | `FOREIGN KEY (vendor_order_id) REFERENCES voxbazaar.vendor_orders(id) ON DELETE RESTRICT` |
| `seller_transfer_operations_pkey` | primary key | `PRIMARY KEY (vendor_order_id)` |
| `seller_transfer_operations_idempotency_key_key` | unique | `UNIQUE (idempotency_key)` |
| `seller_transfer_operations_stripe_transfer_id_key` | unique | `UNIQUE (stripe_transfer_id)` |

Indexes:

- `CREATE UNIQUE INDEX seller_transfer_operations_pkey ON voxbazaar.seller_transfer_operations USING btree (vendor_order_id)`
- `CREATE UNIQUE INDEX seller_transfer_operations_idempotency_key_key ON voxbazaar.seller_transfer_operations USING btree (idempotency_key)`
- `CREATE UNIQUE INDEX seller_transfer_operations_stripe_transfer_id_key ON voxbazaar.seller_transfer_operations USING btree (stripe_transfer_id)`
- `CREATE INDEX seller_transfer_operations_work_idx ON voxbazaar.seller_transfer_operations USING btree (state, lease_expires_at)`

### payout_accounts

Stripe Connect account link per shop.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `shop_id` | text | no |  | SI |
| `status` | text | no | `'not_connected'::text` | SIU |
| `stripe_account_id` | text | yes |  | SIU |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `payout_accounts_shop_id_fkey` | foreign key | `FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id) ON DELETE CASCADE` |
| `payout_accounts_pkey` | primary key | `PRIMARY KEY (shop_id)` |

Indexes:

- `CREATE UNIQUE INDEX payout_accounts_pkey ON voxbazaar.payout_accounts USING btree (shop_id)`
- `CREATE UNIQUE INDEX payout_stripe_account_unique ON voxbazaar.payout_accounts USING btree (stripe_account_id) WHERE (stripe_account_id IS NOT NULL)`

## Trust & community

### verifications

Seller identity/INFORM Act verification state per shop.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `shop_id` | text | no |  | SI |
| `status` | text | no | `'not_started'::text` | SIU |
| `data` | jsonb | no | `'{}'::jsonb` | SIU |
| `submitted_at` | timestamp with time zone | yes |  | SIU |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `verifications_shop_id_fkey` | foreign key | `FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id) ON DELETE CASCADE` |
| `verifications_pkey` | primary key | `PRIMARY KEY (shop_id)` |

Indexes:

- `CREATE UNIQUE INDEX verifications_pkey ON voxbazaar.verifications USING btree (shop_id)`

### threads

Buyer-seller conversations; messages stored as a JSON array.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `shop_id` | text | no |  | SI |
| `buyer_email` | text | no |  | SI |
| `buyer_name` | text | no |  | SI |
| `product_id` | text | yes |  | SI |
| `product_title` | text | yes |  | SI |
| `messages` | jsonb | no | `'[]'::jsonb` | SIU |
| `updated_at` | timestamp with time zone | no | `now()` | SIU |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `thread_messages_array` | check | `CHECK ((jsonb_typeof(messages) = 'array'::text))` |
| `threads_shop_id_fkey` | foreign key | `FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id)` |
| `threads_pkey` | primary key | `PRIMARY KEY (id)` |

Indexes:

- `CREATE UNIQUE INDEX threads_pkey ON voxbazaar.threads USING btree (id)`
- `CREATE INDEX threads_shop_updated_idx ON voxbazaar.threads USING btree (shop_id, updated_at DESC)`
- `CREATE INDEX threads_buyer_updated_idx ON voxbazaar.threads USING btree ((((messages -> 0) ->> 'buyerUserId'::text)), updated_at DESC)`

### reviews

Product reviews tied to a purchased vendor order.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `product_id` | text | no |  | SI |
| `shop_id` | text | no |  | SI |
| `vendor_order_id` | text | no |  | SI |
| `user_id` | text | yes |  | SI |
| `author_name` | text | no |  | SI |
| `rating` | integer | no |  | SI |
| `body` | text | no | `''::text` | SI |
| `reply` | text | yes |  | SIU |
| `status` | text | no | `'published'::text` | SIU |
| `created_at` | timestamp with time zone | no | `now()` | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `reviews_rating_check` | check | `CHECK (((rating >= 1) AND (rating <= 5)))` |
| `reviews_status_check` | check | `CHECK ((status = ANY (ARRAY['published'::text, 'removed'::text])))` |
| `reviews_product_id_fkey` | foreign key | `FOREIGN KEY (product_id) REFERENCES voxbazaar.products(id) ON DELETE CASCADE` |
| `reviews_shop_id_fkey` | foreign key | `FOREIGN KEY (shop_id) REFERENCES voxbazaar.shops(id)` |
| `reviews_user_id_fkey` | foreign key | `FOREIGN KEY (user_id) REFERENCES voxbazaar.users(id)` **(no covering index)** |
| `reviews_vendor_order_id_fkey` | foreign key | `FOREIGN KEY (vendor_order_id) REFERENCES voxbazaar.vendor_orders(id)` |
| `reviews_pkey` | primary key | `PRIMARY KEY (id)` |
| `reviews_vendor_order_id_product_id_key` | unique | `UNIQUE (vendor_order_id, product_id)` |

Indexes:

- `CREATE UNIQUE INDEX reviews_pkey ON voxbazaar.reviews USING btree (id)`
- `CREATE UNIQUE INDEX reviews_vendor_order_id_product_id_key ON voxbazaar.reviews USING btree (vendor_order_id, product_id)`
- `CREATE INDEX reviews_shop_created_idx ON voxbazaar.reviews USING btree (shop_id, created_at DESC)`
- `CREATE INDEX reviews_product_created_idx ON voxbazaar.reviews USING btree (product_id, created_at DESC)`

### reports

Moderation reports on products, shops or reviews.

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | SI |
| `target_type` | text | no |  | SI |
| `target_id` | text | no |  | SI |
| `target` | text | no |  | SI |
| `reason` | text | no |  | SI |
| `details` | text | no | `''::text` | SI |
| `reporter` | text | no |  | SI |
| `status` | text | no | `'open'::text` | SIU |
| `note` | text | no | `''::text` | SIU |
| `created_at` | timestamp with time zone | no | `now()` | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `reports_target_type_check` | check | `CHECK ((target_type = ANY (ARRAY['product'::text, 'shop'::text, 'review'::text])))` |
| `reports_pkey` | primary key | `PRIMARY KEY (id)` |

Indexes:

- `CREATE UNIQUE INDEX reports_pkey ON voxbazaar.reports USING btree (id)`

## Platform

### settings

Key/value marketplace settings (fee rate, tax fallback rates, banners).

`vb_app` table privileges: INSERT, SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `key` | text | no |  | SI |
| `value` | jsonb | no |  | SIU |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `settings_pkey` | primary key | `PRIMARY KEY (key)` |

Indexes:

- `CREATE UNIQUE INDEX settings_pkey ON voxbazaar.settings USING btree (key)`

### audit_log

Append-only actor/action log (vb_app may insert actor/action only).

`vb_app` table privileges: SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | bigint | no | `nextval('voxbazaar.audit_log_id_seq'::regclass)` | S |
| `at` | timestamp with time zone | no | `now()` | S |
| `actor` | text | no |  | SI |
| `action` | text | no |  | SI |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `audit_log_pkey` | primary key | `PRIMARY KEY (id)` |

Indexes:

- `CREATE UNIQUE INDEX audit_log_pkey ON voxbazaar.audit_log USING btree (id)`
- `CREATE INDEX audit_log_at_idx ON voxbazaar.audit_log USING btree (at DESC)`

### schema_migrations

Migration receipts written by the migration driver; read-only for vb_app.

`vb_app` table privileges: SELECT

| Column | Type | Null | Default | vb_app |
| --- | --- | --- | --- | --- |
| `id` | text | no |  | S |
| `name` | text | no |  | S |
| `sha256` | character(64) | no |  | S |
| `applied_at` | timestamp with time zone | no | `now()` | S |
| `applied_by` | text | no | `SESSION_USER` | S |

| Constraint | Kind | Definition |
| --- | --- | --- |
| `schema_migrations_id_check` | check | `CHECK ((id ~ '^[0-9]{4}$'::text))` |
| `schema_migrations_sha256_check` | check | `CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text))` |
| `schema_migrations_pkey` | primary key | `PRIMARY KEY (id)` |
| `schema_migrations_name_key` | unique | `UNIQUE (name)` |

Indexes:

- `CREATE UNIQUE INDEX schema_migrations_pkey ON voxbazaar.schema_migrations USING btree (id)`
- `CREATE UNIQUE INDEX schema_migrations_name_key ON voxbazaar.schema_migrations USING btree (name)`
