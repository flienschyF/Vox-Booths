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

- Checkout requires both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`; missing or incomplete configuration returns `503 PAYMENTS_NOT_CONFIGURED` before creating orders or reserving stock.
- For local fixtures only, explicitly set `ALLOW_UNPAID_TEST_ORDERS=true` with `NODE_ENV=development` or `test` and both Stripe values empty. This retains the existing no-charge `payment.mode: none` response. The flag is ignored in staging/production and never bypasses an incomplete Stripe setup.
- With Stripe: activate `PAYMENT_SAFETY_ENABLED=true` only after separate migration/grant verification. `POST /api/orders` creates a PaymentIntent with an order-specific idempotency key. Verified success webhooks mark it paid. Failed attempts keep stock reserved; terminal cancellation releases it once. Late success after release requires reconciliation.
- Seller order mutations require confirmed parent payment; unpaid attempts return `409 PAYMENT_NOT_CONFIRMED` before changes, stock restoration, notifications, or refunds.
- Sellers onboard to **Stripe Connect Express** from Payouts. When a shop order is delivered or picked up, its payout is transferred to the seller (`source_transaction` = the order's charge).
- Seller transfers use durable operation records and frozen request keys. Replays/recovery cannot create another operation for the same vendor order. Uncertain outcomes use read-only provider reconciliation, never an automatic second POST. Existing completed orders are not automatically backfilled.
- Webhook events to enable: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `account.updated`.

## Deploy (Render / Railway / Fly)

Build from the repo root with `apps/api/Dockerfile`. Set the variables from `.env.example`, with `NODE_ENV=production`, a real `JWT_SECRET`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=None`, `CORS_ORIGINS=https://your-web-domain`. The baseline schema runner runs on start; the new `db/migrations/20261102_payment_safety.sql` is deliberately not loaded automatically and needs separate execution approval. Seed only staging: `bun run db:seed`.

The in-memory auth rate limiter assumes a single instance; use a shared store (Redis) before scaling out.


## P0 security regression checks (no database)

From `apps/api` run:

```bash
bun test ./test/security-p0.test.ts ./test/payment-safety.test.ts ./test/durable-payments.test.ts
bun run typecheck
```

The focused HTTP regression suite uses real routing, authorization and JWT verification with in-memory SQL fixtures. Database, email, storage and payment services are replaced before importing the API; unexpected SQL and external calls fail the tests. Mocks run in a child process so they cannot contaminate the existing integration suite. No database URL, migration, seed or reset is required.

Do not use the unfiltered `bun test` command for database-free verification: the existing `test/api.test.ts` resets its configured database. Integration tests require a separately verified disposable database and explicit authorization for that reset.

See `docs/API_CONTRACT.md` in the repository root for the tightened ownership rules and legacy-conversation limitations. This patch does not make the payment lifecycle production-safe.

Implementation, exact migration SQL, activation prerequisites, recovery behavior, integration checklist and known limitations: `docs/PAYMENT_SAFETY_IMPLEMENTATION.md` at the repository root.
