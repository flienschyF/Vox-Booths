# @voxbazaar/api

TypeScript API on the **Bun** runtime with **PostgreSQL**. No web framework: a small router (`src/lib/http.ts`), Bun's built-in Postgres driver, Bun password hashing (argon2id) and Bun's S3 client. External services (Stripe, Resend, R2) are called over HTTPS.

## Run locally

```bash
# 1. Postgres 15+ running (Docker: docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=voxbazaar postgres:16)
cp .env.example .env
bun run db:setup     # create tables + seed (8 shops, 30 products, dev accounts)
bun run dev          # http://localhost:4000/api/health
```

Dev accounts (seed only — never in production):

| Role | Email | Password |
| --- | --- | --- |
| Buyer | buyer@voxbazaar.dev | Buyer12345 |
| Seller | `<shop-slug>@voxbazaar.dev`, e.g. blue-ridge-clayworks@voxbazaar.dev | Seller12345 |
| Super Admin | admin@voxbazaar.dev | Admin12345 |
| Support | support@voxbazaar.dev | Support12345 |
| Moderator | moderator@voxbazaar.dev | Moderator12345 |

## Tests

```bash
createdb voxbazaar_test
DATABASE_URL=postgres://postgres:postgres@localhost:5432/voxbazaar_test bun test
```
13 end-to-end tests (121 assertions) cover catalog, auth and token rotation, multi-shop quote and checkout, stock, guest order access, seller fulfilment, verified-purchase reviews, messaging, seller onboarding and verification, every staff permission, moderation, refunds, users/staff, categories, settings, finance and uploads.

## Staff roles

| Permission | Super Admin | Support | Moderator |
| --- | :-: | :-: | :-: |
| Overview | ✓ | ✓ | ✓ |
| Sellers: view / approve, reject, suspend | ✓ / ✓ | ✓ / – | ✓ / ✓ |
| Listings, reviews & reports moderation | ✓ | – | ✓ |
| Orders & refunds | ✓ | ✓ | – |
| Users (disable/enable) | ✓ | ✓ | – |
| Staff, categories, finance, settings, audit log | ✓ | – | – |

Enforced in `src/lib/auth.ts` via `PERMISSIONS` from `@voxbazaar/shared`.

## Payments

- Without `STRIPE_SECRET_KEY`, orders are recorded as **paid without charging** (local/staging only; a warning is logged in production).
- With Stripe: `POST /api/orders` creates a PaymentIntent and returns `clientSecret`. The order becomes paid only via the webhook `payment_intent.succeeded` (`/api/webhooks/stripe`). Failed or cancelled payments release stock.
- Sellers onboard to **Stripe Connect Express** from Payouts. When a shop order is delivered or picked up, its payout is transferred to the seller (`source_transaction` = the order's charge).
- Webhook events to enable: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `account.updated`.

## Deploy (Render / Railway / Fly)

Build from the repo root with `apps/api/Dockerfile`. Set the variables from `.env.example`, with `NODE_ENV=production`, a real `JWT_SECRET`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=None`, `CORS_ORIGINS=https://your-web-domain`. Migrations run on start. Seed only staging: `bun run db:seed`.

The in-memory auth rate limiter assumes a single instance; use a shared store (Redis) before scaling out.
