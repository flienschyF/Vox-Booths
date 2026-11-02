# VoxBazaar

**Your Business. Your Booth. Your Marketplace.** A US marketplace where independent makers open a branded booth and sell to buyers nationwide. A Voxlumedia company.

| Package | What | Stack |
| --- | --- | --- |
| `apps/api` | REST API, database, payments, email, media | Bun + TypeScript, PostgreSQL |
| `apps/web` | Storefront, My Shop Dashboard (`/studio`), Marketplace Admin (`/admin`) | Next.js (App Router), React |
| `apps/mobile` | Android/iOS app with buyer, seller and staff views | Expo (React Native) |
| `packages/shared` | Types, permissions, statuses, money/date formatting | TypeScript, no dependencies |

## Quick start (local)

Requirements: Node 22, pnpm 10 (`corepack enable`), Bun 1.2+, PostgreSQL 15+ (or Docker).

```bash
pnpm install
docker run -d --name vb-db -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=voxbazaar postgres:16
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm db:setup           # tables + seed data
pnpm dev                # API :4000 and web :3000 (Turborepo)
```

Open http://localhost:3000 and sign in with a seeded account:

| Role | Email | Password |
| --- | --- | --- |
| Buyer | buyer@voxbazaar.dev | Buyer12345 |
| Seller | blue-ridge-clayworks@voxbazaar.dev | Seller12345 |
| Super Admin | admin@voxbazaar.dev | Admin12345 |
| Support | support@voxbazaar.dev | Support12345 |
| Moderator | moderator@voxbazaar.dev | Moderator12345 |

Mobile: see `apps/mobile/README.md`.

## Staging deploy (suggested)

| Part | Service | Notes |
| --- | --- | --- |
| Database | Neon (Postgres) | copy the connection string to `DATABASE_URL` |
| API | Render / Railway (Docker, `apps/api/Dockerfile`, build context = repo root) | `NODE_ENV=production`, `JWT_SECRET`, `WEB_URL`, `CORS_ORIGINS`, Stripe/Resend/R2 keys; run `bun db/seed.ts` once for staging data |
| Web | Vercel (root `apps/web`) | `API_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` |
| Media | Cloudflare R2 | `S3_*` variables on the API |
| Email | Resend | `RESEND_API_KEY`, verified sending domain |
| Payments | Stripe (test mode) + Connect Express | webhook → `https://<api>/api/webhooks/stripe` |

## Verification done

- API: 13 end-to-end tests / 121 assertions against PostgreSQL (`apps/api/test`).
- Web: full browser run (Playwright) against the real API — browse, multi-shop bag, checkout validation, order, seller shipping with tracking, delivery, verified review, admin pages for each staff role, settings → home banner, mobile layout.
- Mobile: API client exercised against the running API (login, refresh rotation, role permissions, logout); screens compile; **not yet run on a device** — first `pnpm dev` in `apps/mobile` is the check.
- `next build` and `expo` builds have not been run in the authoring environment (no package registry access); run `pnpm build` once and report any error.

## Docs

- `docs/API_CONTRACT.md` — every endpoint, request and response
- `apps/*/README.md` — per-app setup and deploy
