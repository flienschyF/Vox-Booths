-- TEST-OWNED FIXTURE DDL ONLY. No migrations, migration history or hosted schema adoption.
-- Minimal reviewed backend column contract; full migration/trigger compatibility is a separate gate.
create schema voxbazaar;
create table voxbazaar.mvp_gate_identity(run text primary key);
create table voxbazaar.users(id text primary key,email text not null unique,password_hash text not null,full_name text not null,role text not null default 'buyer',staff_role text,status text not null default 'active',shop_id text,created_at timestamptz not null default now());
create table voxbazaar.refresh_tokens(id text primary key,user_id text references voxbazaar.users,token_hash text not null unique,expires_at timestamptz not null,revoked_at timestamptz,created_at timestamptz not null default now());
create table voxbazaar.categories(slug text primary key,name text not null,image text not null default '',position int not null default 0,active boolean not null default true);
create table voxbazaar.shops(id text primary key,slug text not null unique,owner_id text not null references voxbazaar.users,name text not null,tagline text not null default '',story text not null default '',category text not null default '',city text not null,state text not null,brand_color text not null default '#1B63E0',logo text not null default '',cover text not null default '',instagram text not null default '',website text not null default '',status text not null default 'pending',status_reason text not null default '',founding boolean not null default false,featured boolean not null default false,shipping jsonb not null,policies jsonb not null default '{}',created_at timestamptz not null default now());
create table voxbazaar.products(id text primary key,slug text not null unique,shop_id text not null references voxbazaar.shops,title text not null,category text not null references voxbazaar.categories,description text not null default '',materials text not null default '',price_cents int not null check(price_cents>=100),sale_price_cents int,stock int check(stock is null or stock>=0),tags text[] not null default '{}',images jsonb not null default '[]',video_url text not null default '',variants jsonb,personalization jsonb,processing_days jsonb,weight_oz numeric,dimensions text not null default '',status text not null default 'draft',moderation_reason text not null default '',featured boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table voxbazaar.orders(id text primary key,created_at timestamptz not null default now(),buyer_id text references voxbazaar.users,email text not null,access_key text not null,contact jsonb not null,address jsonb,items_cents int not null,shipping_cents int not null,tax_cents int not null,total_cents int not null,payment jsonb not null,
 check(items_cents>=0 and shipping_cents>=0 and tax_cents>=0 and total_cents>0),check(total_cents::bigint=items_cents::bigint+shipping_cents+tax_cents));
create table voxbazaar.vendor_orders(id text primary key,order_id text not null references voxbazaar.orders,shop_id text not null references voxbazaar.shops,items jsonb not null,delivery text not null,processing_days jsonb not null,subtotal_cents int not null,shipping_cents int not null,tax_cents int not null,platform_fee_cents int not null,payout_cents int not null,status text not null,carrier text not null default '',tracking text not null default '',history jsonb not null default '[]',created_at timestamptz not null default now(),unique(order_id,shop_id),check(payout_cents::bigint+platform_fee_cents=subtotal_cents::bigint+shipping_cents));
create table voxbazaar.refunds(id text primary key,order_id text not null references voxbazaar.orders,vendor_order_id text not null references voxbazaar.vendor_orders,amount_cents int not null check(amount_cents>0),reason text not null,actor text not null,provider_ref text not null default '',created_at timestamptz not null default now());
create table voxbazaar.threads(id text primary key,shop_id text not null references voxbazaar.shops,buyer_email text not null,buyer_name text not null,product_id text,product_title text,messages jsonb not null default '[]',updated_at timestamptz not null default now());
create table voxbazaar.reviews(id text primary key,product_id text not null references voxbazaar.products,shop_id text not null references voxbazaar.shops,vendor_order_id text not null references voxbazaar.vendor_orders,user_id text references voxbazaar.users,author_name text not null,rating int not null check(rating between 1 and 5),body text not null default '',reply text,status text not null default 'published',created_at timestamptz not null default now(),unique(vendor_order_id,product_id));
create table voxbazaar.reports(id text primary key,target_type text not null,target_id text not null,target text not null,reason text not null,details text not null default '',reporter text not null,status text not null default 'open',note text not null default '',created_at timestamptz not null default now());
create table voxbazaar.verifications(shop_id text primary key references voxbazaar.shops,status text not null default 'not_started',data jsonb not null default '{}',submitted_at timestamptz);
create table voxbazaar.payout_accounts(shop_id text primary key references voxbazaar.shops,status text not null default 'not_connected',stripe_account_id text);
create table voxbazaar.settings(key text primary key,value jsonb not null);
create table voxbazaar.audit_log(id bigserial primary key,at timestamptz not null default now(),actor text not null,action text not null);
create role vb_app login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
-- Match the existing baseline defaults used by the real seller-application route.
alter table voxbazaar.shops alter column shipping set default '{"flatRateCents":600,"freeOverCents":null,"pickup":false,"processingDays":[2,4]}'::jsonb;
create role mvp_observer login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
revoke all on schema voxbazaar from public;
revoke all on all tables in schema voxbazaar from public;
grant usage on schema voxbazaar to vb_app,mvp_observer;
grant select,insert on all tables in schema voxbazaar to vb_app;
grant update(password_hash,full_name,role,staff_role,status,shop_id) on voxbazaar.users to vb_app;
grant update(revoked_at) on voxbazaar.refresh_tokens to vb_app;
grant update on voxbazaar.products,voxbazaar.shops,voxbazaar.verifications,voxbazaar.payout_accounts,voxbazaar.threads,voxbazaar.reports,voxbazaar.reviews,voxbazaar.settings to vb_app;
grant update(payment) on voxbazaar.orders to vb_app;
grant update(status,carrier,tracking,history) on voxbazaar.vendor_orders to vb_app;
grant delete on voxbazaar.products to vb_app;
grant usage on all sequences in schema voxbazaar to vb_app;
grant select on voxbazaar.mvp_gate_identity,voxbazaar.products,voxbazaar.orders,voxbazaar.vendor_orders to mvp_observer;
