-- VoxBazaar database schema (PostgreSQL 15+). Money is always integer cents.
-- Run with: bun run db:migrate   (idempotent; safe to re-run)

create table if not exists users (
  id            text primary key,
  email         text not null unique,
  password_hash text not null,
  full_name     text not null,
  role          text not null default 'buyer' check (role in ('buyer','seller','admin')),
  staff_role    text check (staff_role in ('super_admin','support','moderator')),
  status        text not null default 'active' check (status in ('active','disabled')),
  shop_id       text,
  created_at    timestamptz not null default now()
);

create table if not exists refresh_tokens (
  id          text primary key,
  user_id     text not null references users(id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists categories (
  slug      text primary key,
  name      text not null,
  image     text not null default '',
  position  int not null default 0,
  active    boolean not null default true
);

create table if not exists shops (
  id            text primary key,
  slug          text not null unique,
  owner_id      text not null references users(id),
  name          text not null,
  tagline       text not null default '',
  story         text not null default '',
  category      text not null default '',
  city          text not null,
  state         text not null,
  brand_color   text not null default '#1B63E0',
  logo          text not null default '',
  cover         text not null default '',
  instagram     text not null default '',
  website       text not null default '',
  status        text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  status_reason text not null default '',
  founding      boolean not null default false,
  featured      boolean not null default false,
  shipping      jsonb not null default '{"flatRateCents":600,"freeOverCents":null,"pickup":false,"processingDays":[2,4]}',
  policies      jsonb not null default '{"returns":"Returns accepted within 30 days of delivery for unused items."}',
  created_at    timestamptz not null default now()
);

create table if not exists products (
  id                text primary key,
  slug              text not null unique,
  shop_id           text not null references shops(id) on delete cascade,
  title             text not null,
  category          text not null references categories(slug),
  description       text not null default '',
  materials         text not null default '',
  price_cents       int not null check (price_cents >= 100),
  sale_price_cents  int,
  stock             int,                 -- null = made to order
  tags              text[] not null default '{}',
  images            jsonb not null default '[]',
  video_url         text not null default '',
  variants          jsonb,               -- {name, options:[{label, priceCents?, stock?}]}
  personalization   jsonb,               -- {label, maxLength, required}
  processing_days   jsonb,               -- [min,max] or null = shop default
  weight_oz         numeric,
  dimensions        text not null default '',
  status            text not null default 'draft' check (status in ('published','draft','removed')),
  moderation_reason text not null default '',
  featured          boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists products_shop_idx on products(shop_id);
create index if not exists products_search_idx on products using gin (to_tsvector('english', title || ' ' || description || ' ' || materials));

create table if not exists orders (
  id             text primary key,
  created_at     timestamptz not null default now(),
  buyer_id       text references users(id),
  email          text not null,
  access_key     text not null,          -- lets a guest open their order page
  contact        jsonb not null,
  address        jsonb,
  items_cents    int not null,
  shipping_cents int not null,
  tax_cents      int not null,
  total_cents    int not null,
  payment        jsonb not null           -- {status, provider, intentId, paidAt}
);

create table if not exists vendor_orders (
  id                 text primary key,
  order_id           text not null references orders(id) on delete cascade,
  shop_id            text not null references shops(id),
  items              jsonb not null,
  delivery           text not null check (delivery in ('ship','pickup')),
  processing_days    jsonb not null,
  subtotal_cents     int not null,
  shipping_cents     int not null,
  tax_cents          int not null,
  platform_fee_cents int not null,
  payout_cents       int not null,
  status             text not null,
  carrier            text not null default '',
  tracking           text not null default '',
  history            jsonb not null default '[]',
  created_at         timestamptz not null default now()
);
create index if not exists vendor_orders_shop_idx on vendor_orders(shop_id);

create table if not exists refunds (
  id              text primary key,
  order_id        text not null references orders(id),
  vendor_order_id text not null references vendor_orders(id),
  amount_cents    int not null,
  reason          text not null,
  actor           text not null,
  provider_ref    text not null default '',
  created_at      timestamptz not null default now()
);

create table if not exists threads (
  id            text primary key,
  shop_id       text not null references shops(id),
  buyer_email   text not null,
  buyer_name    text not null,
  product_id    text,
  product_title text,
  messages      jsonb not null default '[]',
  updated_at    timestamptz not null default now()
);

create table if not exists reviews (
  id              text primary key,
  product_id      text not null references products(id) on delete cascade,
  shop_id         text not null references shops(id),
  vendor_order_id text not null references vendor_orders(id),
  user_id         text references users(id),
  author_name     text not null,
  rating          int not null check (rating between 1 and 5),
  body            text not null default '',
  reply           text,
  status          text not null default 'published' check (status in ('published','removed')),
  created_at      timestamptz not null default now(),
  unique (vendor_order_id, product_id)
);

create table if not exists reports (
  id          text primary key,
  target_type text not null check (target_type in ('product','shop','review')),
  target_id   text not null,
  target      text not null,
  reason      text not null,
  details     text not null default '',
  reporter    text not null,
  status      text not null default 'open',
  note        text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists verifications (
  shop_id      text primary key references shops(id) on delete cascade,
  status       text not null default 'not_started',
  data         jsonb not null default '{}',
  submitted_at timestamptz
);

create table if not exists payout_accounts (
  shop_id           text primary key references shops(id) on delete cascade,
  status            text not null default 'not_connected',
  stripe_account_id text
);

create table if not exists settings (
  key   text primary key,
  value jsonb not null
);

create table if not exists audit_log (
  id     bigserial primary key,
  at     timestamptz not null default now(),
  actor  text not null,
  action text not null
);
