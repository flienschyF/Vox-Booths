# VoxBazaar database ERD

Generated from the catalog of a database built from `apps/api/db/migrations` 0001-0007 (schema `voxbazaar`), which is fingerprint-identical to Supabase Development (see `AUDIT_AND_GAP_REPORT.md`). Regenerate with `docs/database/audit/tools/catalog.sql` after any migration.

## Relationships

```mermaid
erDiagram
  categories ||--o{ products : "category"
  orders ||--o{ order_items : "order_id"
  orders ||--o{ order_status_history : "order_id"
  orders ||--o{ refunds : "order_id"
  orders ||--o{ vendor_orders : "order_id"
  products ||--o{ order_items : "product_id"
  products ||--o{ reviews : "product_id"
  shops |o--o{ users : "shop_id"
  shops ||--o{ order_items : "shop_id"
  shops ||--o{ products : "shop_id"
  shops ||--o{ reviews : "shop_id"
  shops ||--o{ threads : "shop_id"
  shops ||--o{ vendor_orders : "shop_id"
  shops ||--o| payout_accounts : "shop_id"
  shops ||--o| verifications : "shop_id"
  users |o--o{ orders : "buyer_id"
  users |o--o{ reviews : "user_id"
  users ||--o{ refresh_tokens : "user_id"
  users ||--o| shops : "owner_id"
  vendor_orders ||--o{ order_items : "vendor_order_id"
  vendor_orders ||--o{ order_status_history : "vendor_order_id"
  vendor_orders ||--o{ refunds : "vendor_order_id"
  vendor_orders ||--o{ refunds : "vendor_order_id,order_id"
  vendor_orders ||--o{ reviews : "vendor_order_id"
  vendor_orders ||--o| seller_transfer_operations : "vendor_order_id"
```

## Entities (key columns)

```mermaid
erDiagram
  audit_log {
    bigint id PK
  }
  categories {
    text slug PK
  }
  order_items {
    bigint id PK
    text vendor_order_id FK
    text order_id FK
    text shop_id FK
    text product_id FK
    int unit_cents
    int line_cents
  }
  order_status_history {
    bigint id PK
    text vendor_order_id FK
    text order_id FK
  }
  orders {
    text id PK
    text buyer_id FK
    text email
    int items_cents
    int shipping_cents
    int tax_cents
    int total_cents
    jsonb payment
  }
  payout_accounts {
    text shop_id PK
    text status
  }
  products {
    text id PK
    text slug
    text shop_id FK
    text category FK
    int price_cents
    int sale_price_cents
    int stock
    text status
  }
  refresh_tokens {
    text id PK
    text user_id FK
  }
  refunds {
    text id PK
    text order_id FK
    text vendor_order_id FK
    int amount_cents
  }
  reports {
    text id PK
    text status
  }
  reviews {
    text id PK
    text product_id FK
    text shop_id FK
    text vendor_order_id FK
    text user_id FK
    text status
  }
  schema_migrations {
    text id PK
  }
  seller_transfer_operations {
    text vendor_order_id PK
    int amount_cents
    text state
  }
  settings {
    text key PK
  }
  shops {
    text id PK
    text slug
    text owner_id FK
    text state
    text status
  }
  stripe_webhook_events {
    text event_id PK
  }
  threads {
    text id PK
    text shop_id FK
  }
  users {
    text id PK
    text email
    text role
    text staff_role
    text status
    text shop_id FK
  }
  vendor_orders {
    text id PK
    text order_id FK
    text shop_id FK
    jsonb items
    text delivery
    int subtotal_cents
    int shipping_cents
    int tax_cents
    int platform_fee_cents
    int payout_cents
    text status
  }
  verifications {
    text shop_id PK
    text status
  }
```

Cardinality: `||--o{` required one-to-many, `|o--o{` optional parent, `||--o|` one-to-one. Composite foreign keys are labelled with all columns.
