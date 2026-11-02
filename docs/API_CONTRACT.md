# VoxBazaar Frontend ↔ API Contract

The frontend never calls `fetch` or `localStorage` from UI components. Every screen calls `api.*` from `src/api/index.js`:

- `VITE_API_URL` set → `src/api/http.js` (real backend over HTTPS)
- `VITE_API_URL` empty → `src/api/local/index.js` (same functions, browser-persisted store; for development and design review only)

Both implementations must behave identically. When the backend changes a rule, change the local adapter in the same pull request.

## Conventions

| Topic | Rule |
| --- | --- |
| Money | Integer **cents** (`priceCents`, `totalCents`). Currency is always `USD`. The UI only formats. |
| Success body | `{ "data": … , "meta": { … } }`. List endpoints put `total` in `meta`. |
| Error body | `{ "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [{ "field": "zip", "message": "…" }] } }` |
| Status codes | 401 unauthenticated · 403 wrong role · 404 not found · 409 conflict (stock, status flow) · 422 validation · 429 rate limit |
| Auth | `POST /api/auth/login` returns `{ user, accessToken }` and sets an **httpOnly refresh cookie**. Access token is kept in memory only. On 401 the client calls `POST /api/auth/refresh` once and retries. |
| CORS | Allow the frontend origin with `credentials: include`. |
| Roles | `buyer`, `seller`, `admin`. Seller endpoints are scoped to the caller's own shop server-side. |

## Endpoints

### Auth
| Method | Path | Body / notes |
| --- | --- | --- |
| POST | `/api/auth/register` | `{ fullName, email, password }` → `{ user, accessToken }` |
| POST | `/api/auth/login` | `{ email, password }` → `{ user, accessToken }` |
| POST | `/api/auth/refresh` | cookie → `{ accessToken }` |
| POST | `/api/auth/logout` | clears cookie |
| GET | `/api/auth/me` | → `user` `{ id, email, fullName, role, shopId }` |
| POST | `/api/auth/password-reset` | `{ email }` → always 200 (no account enumeration) |

### Catalog (public)
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/categories` | with `productCount` |
| GET | `/api/products` | query: `q, category, state, tags (comma list: personalized, made-to-order, free-shipping, pickup, on-sale, vintage, in-stock), sort (newest, price-asc, price-desc), page, limit`. Only published products of approved shops. |
| GET | `/api/products/:slug` | → `{ product, shop, more, similar }` |
| GET | `/api/shops` | query: `state, founding, q` |
| GET | `/api/shops/:slug` | → `{ shop, products }`. Shop exposes **city and state only**, never a street address. |

### Checkout & orders
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/checkout/quote` | `{ items:[{productId, variant, personalization, quantity}], delivery:{[shopId]:'ship'\|'pickup'}, destination:{state, zip} }` → `{ shops:[{shopId, shop, items, delivery, pickupAvailable, flatRateCents, freeOverCents, processingDays, subtotalCents, shippingCents, taxCents, totalCents}], errors:[{productId, message}], itemsCents, shippingCents, taxCents, totalCents, taxEstimated, taxRegion }`. **The server is the only source of prices, shipping and tax.** |
| POST | `/api/orders` | `{ items, delivery, contact:{email, fullName, phone}, address:{line1, line2, city, state, zip} }` → `{ order, payment:{ clientSecret } }`. Creates one parent order + one **vendor order per shop**, a Stripe PaymentIntent, and reserves stock. Guests allowed. |
| GET | `/api/orders/:id` | buyer, guest with order token, or admin |
| GET | `/api/orders` | signed-in buyer's orders |

Order is marked paid by the **Stripe webhook** (`payment_intent.succeeded`), not by the browser. Vendor order statuses: `awaiting_shipment → shipped → delivered`, `preparing_pickup → ready_for_pickup → picked_up`, plus `cancelled`, `refunded`. `shipped` requires `carrier` + `tracking`.

### Messages
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/messages` | `{ shopId, productId?, body, email? }` (email required for guests) |
| GET | `/api/messages/threads` | buyer sees own threads; seller sees shop threads |
| POST | `/api/messages/threads/:id` | `{ body }` |

### Seller (role `seller`, own shop only)
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/seller/applications` | `{ shopName, category, city, state, fullName?, email?, password? }` creates a **pending** shop (US states only) and upgrades the user to seller |
| GET | `/api/seller/dashboard` | `{ shop, verification, payouts, stats, lowStock, recentOrders, unreadThreads }` |
| GET/PUT | `/api/seller/shop` | booth profile; slug unique and not reserved |
| GET/POST | `/api/seller/products` | list / create |
| GET/PUT/DELETE | `/api/seller/products/:id` | `{ title, category, description, materials, priceCents, salePriceCents, madeToOrder, stock, images[], videoUrl, variants:{name, options:[{label, priceCents?}]}, personalization:{label, maxLength, required}, processingDays:[min,max], weightOz, dimensions, status }` |
| GET | `/api/seller/orders` | vendor orders incl. `buyer`, `shipTo`, `platformFeeCents`, `payoutCents` |
| PATCH | `/api/seller/orders/:id` | `{ status?, carrier?, tracking? }` (409 on invalid transition) |
| GET/PUT | `/api/seller/shipping` | `{ flatRateCents, freeOverCents, pickup, processingDays }` |
| GET | `/api/seller/payouts` | `{ status, availableCents, pendingCents, feeRate, orders }` |
| POST | `/api/seller/payouts/onboarding` | → `{ url }` Stripe Connect Express onboarding link |
| GET/PUT | `/api/seller/verification` | INFORM Consumers Act details: `{ businessType, legalName, businessName, phone, addressLine1, city, state, zip, homeBased, agreement }`. Tax ID and bank details are collected by Stripe, never by VoxBazaar. |

### Admin (role `admin`; every write is written to the audit log)
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/stats` | GMV, fees, sellers, pending, live products, open reports, recent orders |
| GET | `/api/admin/sellers?status=` | includes owner, verification detail, payout status |
| PATCH | `/api/admin/sellers/:id` | `{ status: approved\|rejected\|suspended\|pending, reason }` (reason required to reject/suspend) |
| GET | `/api/admin/products?status=` | |
| PATCH | `/api/admin/products/:id` | `{ status: published\|removed, reason }` |
| GET | `/api/admin/orders` | |
| POST | `/api/admin/orders/:id/refunds` | `{ vendorOrderId, amountCents, reason }` (≤ refundable amount; Stripe refund) |
| GET | `/api/admin/reports` · PATCH `/api/admin/reports/:id` | `{ status: resolved\|dismissed, note }` |
| GET | `/api/admin/audit` | |

### Other
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/reports` | `{ targetType: product\|shop, targetId, reason, details }` |
| POST | `/api/media` | multipart `file` (JPG/PNG/WebP ≤ 10 MB, MP4/WebM ≤ 100 MB) → `{ url }` on object storage/CDN |

---

## v3 additions (implemented in `apps/api`)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/login`, `/register`, `/refresh`, `/logout` | Send `{ client: 'mobile' }` (and `refreshToken` for refresh/logout) to receive/use the refresh token in the body instead of a cookie |
| POST | `/api/auth/password-reset/confirm` | `{ token, password }` (token from the email, 1 hour) |
| GET | `/api/home` | `{ banner, featuredShops, featuredProducts, states }` managed in Admin → Settings |
| GET | `/api/products/:slug`, `/api/shops/:slug` | now also return `reviews`; products and shop summaries carry `ratingAvg`, `ratingCount`, `verified` |
| POST | `/api/reviews` | `{ vendorOrderId, productId, rating 1–5, body, key? }` verified purchase only, after delivered/picked up, once per item |
| GET | `/api/seller/reviews` · POST `/api/seller/reviews/:id/reply` | one public reply per review |
| — | Product `variants.options[].stock` | per-option stock; product `stock` is null when options carry stock |
| GET/PATCH | `/api/admin/reviews[/:id]` | `{ status: published\|removed }` |
| GET/PATCH | `/api/admin/users[/:id]` | `?q=&role=` · `{ status: active\|disabled, staffRole?: super_admin\|support\|moderator\|null }` |
| POST | `/api/admin/staff` | `{ email, fullName, staffRole, password }` add or promote staff |
| GET/POST/PATCH | `/api/admin/categories[/:slug]` | `{ name, image, position, active }` (food categories rejected) |
| GET | `/api/admin/finance?from=&to=` | GMV, fees, payable/pending payouts, refunds, by shop, by month |
| GET/PUT | `/api/admin/settings` | `{ platformFeeRate, foundingQuota, homeBanner, featuredShopIds, featuredProductIds, fallbackTaxRates }` |
| POST | `/api/webhooks/stripe` | Stripe events (signature verified) |

Order responses include `vendorOrders[].reviewedProductIds`. `POST /api/orders` returns `{ order, accessKey, payment: { mode: 'stripe', clientSecret } | { mode: 'none' } }`; guests open `/orders/:id?key=<accessKey>`.
