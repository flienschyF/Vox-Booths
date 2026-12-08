# VoxBooths (formerly VoxBazaar): notes for Claude Code

US multi-vendor marketplace for independent makers ("Your Business. Your Booth. Your Marketplace."). Product owner: Voxlumedia.
**Brand:** the public brand is **VoxBooths** (renamed from VoxBazaar on 2026-12-07). Internal names keep `voxbazaar` on purpose: the database schema `voxbazaar.*`, the `@voxbazaar/*` packages, storage and cookie keys, the `voxbazaar.com` domain and its email addresses, and the staff authenticator issuer (set in migration 0008). Changing those needs a migration or an infrastructure change, not a text edit.
Requirements: `docs/VoxBazaar Recommendations.pdf` and `docs/VoxBazaar-Project-brief  (1).md` (two spaces before `(1)`).
Out of scope: Semiramis Bazaar.
Event Bazaar: approved by Voxlumedia on 2026-11-30, see `docs/proposals/EVENT_BAZAAR.md`.

## Repo

| Path | What | Target stack (brief §7) | Current state |
| --- | --- | --- | --- |
| `apps/api` | One REST API for web and mobile | Node 22 + Fastify + Zod + Prisma + `jose` | Bun + custom router + raw SQL (being migrated) |
| `apps/web` | Buyer storefront, My Shop Dashboard (`/studio`), Marketplace Admin (`/admin`) | Next.js App Router + TypeScript + Tailwind | Next 15, JSX + global CSS (migrating incrementally) |
| `apps/mobile` | Expo app | Expo + NativeWind | Out of scope for now; keep the API contract compatible |
| `packages/shared` | Shared constants, permissions, types, formatting | + Zod schemas | Raw TS, no build step |

## Commands (Windows: use `corepack pnpm`, `corepack enable` fails with EPERM)

```
corepack pnpm install
corepack pnpm dev            # API :4000 + web :3000 (mobile excluded; use dev:mobile)
corepack pnpm typecheck
corepack pnpm test           # API tests need DATABASE_URL containing "test" (it resets that DB)
corepack pnpm build
corepack pnpm db:setup       # migrate + seed
```

## Rules that must not be broken (brief §6)

1. Money is always integer cents. Never floats.
2. Prices, fees, tax and payouts are calculated only on the backend. Frontends only display.
3. Never assume a single vendor: Order → VendorOrder → OrderItem.
4. Payments use Stripe Connect, separate charges and transfers. Never pool funds and pay sellers manually.
5. Tax is designed in from the start (marketplace facilitator).
6. INFORM Consumers Act verification for high-volume sellers (200+ transactions and $5k+ in 12 months).
7. A seller's home address is never public; location is city and state only.
8. Multi-tenant isolation: a seller can never read another seller's data.
9. Statuses are enums; transitions are validated and recorded in history.
10. Stock changes happen inside database transactions so nothing oversells.

## API contract

- Keep every `/api/*` path and field name stable; web and mobile both depend on them. `docs/API_CONTRACT.md` is the reference (its intro section about Vite and a local adapter is outdated).
- Success: `{ "data": …, "meta": { … } }`. Error: `{ "error": { "code", "message", "details?": [{ field, message }] } }`.
- Status codes: 401 unauthenticated · 403 wrong role · 404 · 409 conflict (stock, status flow) · 422 validation · 429 rate limit.
- Access token in memory; refresh token in an httpOnly cookie (web) or the body with `client: 'mobile'`.

## Official UI terms (PDF §8)

Shop All / Discover & Shop · My Shop Dashboard · Marketplace Admin · Open Your Shop · My Orders · Your Booth · Meet the Makers · Shop Local Makers.
Never use "Vendor Studio", "Admin Dashboard", "Create Bazaar Booth" or "Vendor Orders" in the UI.

## Web conventions

- UI work follows docs/DESIGN_BRIEF.md.
- Preserve the existing look. New UI uses Tailwind utilities mapped to the existing tokens (`--vb-blue #1B63E0`, `--vb-text #142033`, Inter body, Fraunces headings).
- Convert a `.jsx` file to `.tsx` when it is next changed; don't mass-convert.
- Styles: `app/globals.css` is the only stylesheet entry. Pre-Tailwind CSS sits in the `legacy` layer below Tailwind utilities (no Preflight), so utilities win over old element resets. Tokens: `vb-blue`, `ink`, `muted`, `line`, `outline`, `canvas`; helpers `vb-shell`, `btn-reset`, `scroll-row`, `.vbx-btn`, `.vbx-btn-outline`, `.vbx-chip`.
- JS modules imported by `.tsx` have a `.d.ts` beside them (e.g. `src/lib/useResource.d.ts`); delete it when the module itself is converted.
- Bag and saved items load from `localStorage` after mount (`useCart().ready`, `useSaved().ready`); never read browser storage during render (it causes hydration errors).
- Must work at phone, tablet and desktop widths.

## Git

- Work on `feature/...` branches; never commit real `.env` files or keys.
- Payments, payouts and tax changes need tests.
