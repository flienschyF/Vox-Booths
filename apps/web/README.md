# @voxbazaar/web

Next.js (App Router) web app: storefront, **My Shop Dashboard** (`/studio`) and **Marketplace Admin** (`/admin`).

```bash
cp .env.example .env.local
pnpm dev            # http://localhost:3000  (API must run on API_URL, default http://localhost:4000)
pnpm build && pnpm start
```

- The browser calls `/api/*` on the same domain; `next.config.mjs` rewrites it to `API_URL`. The refresh-token cookie is therefore first-party everywhere.
- Product (`/product/[slug]`) and booth (`/shop/[slug]`) pages are rendered on the server with title, description, Open Graph and Product JSON-LD for search engines. `sitemap.xml` and `robots.txt` are generated.
- Dashboards are client-rendered behind a role guard; every action is also enforced by the API. The admin menu only shows what the signed-in staff role may use (Super Admin, Support, Moderator).
- Payments: with `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` set (and `STRIPE_SECRET_KEY` on the API), checkout reserves the order and shows Stripe's Payment Element (card, Apple Pay, Google Pay, Link).
- Page components live in `src/` and are framework-light (plain `<a href>` links are upgraded to client navigation by `Providers`). Routes are thin files under `app/`.

## Deploy (Vercel)

Root directory `apps/web`, framework Next.js. Variables: `API_URL` (your API's public URL), `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SHOW_DEV_ACCOUNTS=false` in production.
