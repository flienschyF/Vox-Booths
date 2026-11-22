# VoxBazaar MVP gap audit

**Date:** 2026-11-19. **Type:** read-only code review. No code, database or hosted service was changed, and nothing was executed against a database.

**Compared against:** `docs/VoxBazaar-Project-brief  (1).md` (§5 modules, §6 rules, §10 roadmap and Phase 1 list) and `CLAUDE.md`.

| Code line | Commit | What it is |
| --- | --- | --- |
| Stack tip (assessed) | `ca67497` | `feature/h2-staff-mfa-enrollment`, PR #75, 29 commits ahead of main |
| Main | `de52f03` | What is merged today |
| Database chain tip | `3a11854` | `feature/sql-proposal-inert-packaging`, PR #68 |

All `file:line` references point to the stack tip `ca67497`, unless a row says otherwise.

## 1. Summary

**The marketplace core is built, but it is not ready for a pilot.** Of the 21 Phase 1 items assessed, 6 are done, 14 are partial and 1 is missing.

The five gaps that matter most:

1. **INFORM Consumers Act threshold: missing.** Nothing counts a seller's transactions or revenue, so high-volume sellers cannot be identified. This is a legal requirement.
2. **Seller verification is not enforced.** The UI says every seller is verified before payouts, but no code requires it. A shop can also be approved with no verification submitted.
3. **The stack tip cannot run on the current database.** Its auth and staff routes call functions from draft migrations 0008 to 0011, which are not adopted. Main and PR #68 both stop at migration 0007.
4. **No staging, hosting, monitoring or job scheduler exists.** Emails are sent once, inline, with no retry.
5. **User text goes into HTML emails unescaped.** A guest can put HTML in a message that is mailed to a seller, and those message routes have no rate limit.

Integration and deployment remain **NO-GO** while RT01/R10 stays HIGH/OPEN.

**Status key.** DONE: works for the MVP as briefed. PARTIAL: usable, with a named gap. MISSING: no implementation.

**Size key.** S: up to 1 day. M: 2 to 5 days. L: more than 1 week.

## 2. Phase 1 status

"Main" shows whether the feature is already merged. "Tip only" means it exists only in the unmerged stack.

### Accounts and sellers

| # | Item | Status | Main | Evidence | What is missing | Size |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Buyer registration and sign-in | PARTIAL | Yes | `apps/api/src/routes/auth.ts:27`, `:38` | Password reset returns 503 at the tip (`auth.ts:73`) until the database mail path exists. It works on main. No email verification exists. | M |
| 2 | Guest checkout | DONE | Yes | `apps/api/src/routes/orders.ts:90`, access key `:139`, check `:84` | Optional: attach guest orders to an account created later. | S |
| 3 | Seller registration (Open Your Shop) | DONE | Yes | `apps/api/src/routes/seller.ts:37-76` | At the tip it needs the draft database functions `become_seller` and `issue_verified_login`. | S |
| 4 | Seller verification | PARTIAL | Yes | Submit `seller.ts:310-326`, review `apps/api/src/routes/admin.ts:89-115`, form `apps/web/src/seller/SellerPages.jsx:30` | Not required before selling or payout. No rejected or resubmit state. No identity document step. The yearly confirmation promised at `SellerPages.jsx:45` does not exist. | M |
| 5 | INFORM threshold (200+ transactions and $5k+ in 12 months) | MISSING | No | No counting code. Only copy mentions it: `SellerPages.jsx:43`, `apps/web/src/views/Help.jsx:25` | Rolling calculation, high-volume flag, forced verification, suspension for non-response, yearly re-certification and buyer-facing seller disclosure. See §3. | L |
| 6 | Booth personalisation | PARTIAL | Yes | `seller.ts:104-125`, `apps/web/src/seller/Booth.tsx:30`, message button `apps/web/src/views/Shop.tsx:100` | Logo, cover, colour, story and policies work. Collections (brief §5) are missing and need storage. | M |

### Catalog and inventory

| # | Item | Status | Main | Evidence | What is missing | Size |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | Products | DONE | Yes | `seller.ts:137-217`, edit conflict check `seller.ts:165` | None for the MVP. | - |
| 8 | Variations, price per variation | PARTIAL | Yes | Price `apps/api/src/lib/quote.ts:34`, validation `seller.ts:150-160` | Price per option works. Only one attribute is possible, so size **and** colour cannot be combined. An option price also overrides a sale price (`quote.ts:34`). | L |
| 9 | Personalisation fields | PARTIAL | Yes | `seller.ts:170`, `quote.ts:28-31` | One text field per product. The brief's data model has several fields. | M |
| 10 | Stock | DONE | Yes | Row lock `apps/api/src/lib/inventory.ts:5-23`, in the order transaction `orders.ts:143`, low stock `seller.ts:88-92` | Optional: a stock movement history. Low-stock alerts appear only on the dashboard. | S |

### Orders and money

| # | Item | Status | Main | Evidence | What is missing | Size |
| --- | --- | --- | --- | --- | --- | --- |
| 11 | Multi-vendor cart and orders | DONE | Yes | Split `quote.ts:44-55`, sub-orders `orders.ts:145-151`, three-maker test `apps/web/tests/integration/real-backend.test.mjs:197` | API code still reads `vendor_orders.items` JSON. The `order_items` table from migration 0006 is filled by a trigger and not read by routes. | S |
| 12 | Commission | PARTIAL | Yes | `orders.ts:146`, settings `admin.ts:332`, report `admin.ts:305` | One global rate, held as a decimal. No Founding Makers discount or per-seller rate (brief §3). Admin allows 0 to 30% while the brief says 3 to 5%. | M |
| 13 | Refunds and cancellation | PARTIAL | Yes | `apps/api/src/lib/refunds.ts`, admin `admin.ts:149-165`, seller cancel `seller.ts:230-237`, cap trigger in migration 0007 | Buyers cannot request a refund or return. Refund rows have no status or history, which rule 9 requires. | M |
| 14 | Order management and manual tracking | PARTIAL | Yes | `seller.ts:227-264`, flow `packages/shared/src/index.ts` (`VENDOR_ORDER_FLOW`) | Transitions and tracking work. Carrier and tracking are typed by hand until Shippo is added. | S |

### Operations

| # | Item | Status | Main | Evidence | What is missing | Size |
| --- | --- | --- | --- | --- | --- | --- |
| 15 | Admin and moderation | DONE | Yes | Routes `admin.ts:60-343`, pages under `apps/web/app/admin/` | Works at the tip only with the draft database functions. The listing-removal email offers an appeal by reply (`admin.ts:135`), and no process handles those replies. | S |
| 16 | Buyer and seller messaging | PARTIAL | Yes | `orders.ts:211-255`, UI `apps/web/src/views/Account.jsx:50` | Guests cannot read or answer replies in the app. Threads are not linked to orders. No rate limit. Unread count only checks the last sender (`seller.ts:85`). | M |
| 17 | Transactional email | PARTIAL | Yes | `apps/api/src/lib/services.ts:101-110`, 14 call sites | No retry or queue. No "delivered" email (`seller.ts:260-261` covers shipped and pickup only). User text is not escaped. Most calls are neither awaited nor caught. | M |
| 18 | Media upload storage | PARTIAL | Yes | `apps/api/src/routes/misc.ts:27-38`, S3 or R2 `services.ts:113-124` | S3 and R2 are supported by configuration but were not tested against a real bucket here. Cloudinary is absent. File type is trusted from the client (`misc.ts:33`). No resizing, quota or cleanup. Local disk is the default. | M |
| 19 | Search and discovery | PARTIAL | Yes | `apps/api/src/routes/catalog.ts:18-44`, Shop Local `apps/web/app/(store)/local/page.jsx` | No price filter (`apps/web/src/views/Products.tsx:13-14`). Every match is loaded into memory before paging (`catalog.ts:25-43`). Location is by state only. | M |
| 20 | Responsive mobile web | PARTIAL | Yes | Viewport support `apps/web/tests/support/browser.mjs:74-75`, width checks `apps/web/tests/e2e/h3-admin.test.mjs:129-139` | Width checks cover only a few screens and are opt-in. No PWA manifest (Sprint 8). | M |
| 21 | Audit log | PARTIAL | Yes | Insert-only grant `apps/api/db/migrations/0004_runtime_privileges.sql:36-37`, reader `admin.ts:343`, UI `apps/web/src/admin/Audit.tsx` | Free text only: no target, IP or structured data. Only the latest 500 rows can be read. Some writes are not recorded, such as review replies (`seller.ts:332`). | M |

### Out of scope for this audit

- **Stripe Connect:** not assessed, by owner instruction.
- **Stripe Tax:** not assessed, by owner instruction.
- **Shippo:** not assessed, by owner instruction.

## 3. INFORM Consumers Act: what is needed

The brief states the threshold as 200+ transactions and $5k+ in 12 months. **Legal counsel should confirm the exact rule before this is built.** As we read the Act, the test looks at any continuous 12-month period within the previous 24 months, and counts only paid transactions made through the marketplace, net of returns. It also sets further buyer disclosure duties for sellers above $20,000 in annual gross revenue.

| Step | Needs the Database team? |
| --- | --- |
| Read-only report of sellers near or above the threshold, built from existing orders | No |
| Stored high-volume flag and threshold history | Yes |
| Required verification, with suspension if the seller does not respond | Yes |
| Yearly re-certification | Yes |
| Seller contact disclosure on listings for sellers above the disclosure threshold | Yes |
| Report-a-problem link on listings (`POST /api/reports` exists, `misc.ts:14`) | No |

## 4. Non-negotiable rules (`CLAUDE.md`)

| # | Rule | Status | Note |
| --- | --- | --- | --- |
| 1 | Money in integer cents | PARTIAL | Amounts are integers, but the fee rate is a decimal multiplied at `orders.ts:146`. |
| 2 | Calculated only on the backend | DONE | `quote.ts`. |
| 3 | Order → VendorOrder → OrderItem | DONE | Migration 0006 adds `order_items`. |
| 4 | Stripe Connect | Out of scope | Not assessed. |
| 5 | Tax designed in | Out of scope | Not assessed. |
| 6 | INFORM verification | MISSING | See §3. |
| 7 | Home address never public | DONE | `seller.ts:308`, `admin.ts:84-86`. The address is stored as plain JSON (database audit AUD-12). |
| 8 | Seller data isolation | DONE | Reviewed seller routes filter by `shop.id`. |
| 9 | Status enums with history | PARTIAL | Vendor orders are enforced by migration 0005. Verification, report and refund statuses are not (database audit AUD-03). |
| 10 | Stock changes in transactions | DONE | `inventory.ts:5-23`. |

## 5. Roadmap position

| Sprint | Focus | Status | Main gap |
| --- | --- | --- | --- |
| 0 | Monorepo, CI/CD, staging, backend migration | PARTIAL | No staging or deploy. Backend migration not started. |
| 1 | Auth, RBAC, seller onboarding and verification | PARTIAL | Verification not enforced. INFORM missing. |
| 2 | Booth, products, variations, personalisation, stock | PARTIAL | Multi-attribute variations, several personalisation fields, collections. |
| 3 | Discovery, search, filters, Shop Local | PARTIAL | Price filter and paging in SQL. |
| 4 | Multi-vendor cart and sub-orders | DONE | None. |
| 5 | Stripe Connect proof of concept | Out of scope | Not assessed. |
| 6 | Shippo, Stripe Tax, refunds and cancellation | PARTIAL | Buyer refund requests. Shippo and Stripe Tax not assessed. |
| 7 | Admin, moderation, messaging, email | PARTIAL | Guest replies, email reliability. |
| 8 | Hardening, E2E, PWA, pilot | PARTIAL | RT01/R10 open, no PWA, no pilot environment. |

## 6. Database support

- **Adopted migrations are identical on main, the stack tip and PR #68.** They stop at 0007.
- **PR #68 adds inert proposals only.** Drafts 0008 to 0011 cover staff identity, MFA, login sessions, throttling and password reset.
- **The stack tip already calls those draft functions**, so it needs their adoption before it can run end to end.
- **The drafts add no MVP product schema.** There is nothing for INFORM tracking, multi-attribute variants, personalisation fields, collections, stock movements or structured audit data.
- **The draft `mail_outbox` accepts only the `password_reset` template**, so it cannot carry order emails as written.

## 7. Infrastructure gaps

| Area | Status | Today | What is missing | Size |
| --- | --- | --- | --- | --- |
| Background jobs | PARTIAL | Four scripts in `apps/api/src/jobs/`, run by hand | Scheduler, queue and retries. BullMQ and Redis are not installed. | L |
| Monitoring | MISSING | `GET /api/health` (`misc.ts:12`) and console logs | Error tracking, uptime alerts, product analytics (Sentry and PostHog in the brief). | M |
| Hosting | MISSING | `apps/api/Dockerfile` only | Chosen hosts, web deployment, secrets handling, production database plan. | M |
| Staging | MISSING | None | A staging environment and automatic deploys. The Definition of Done requires this. | M |
| CI | PARTIAL | `.github/workflows/ci.yml` runs typecheck, tests and build | Lint, browser tests, secret scanning, deploy. | S |
| Rate limiting | PARTIAL | Auth, checkout, MFA and Connect routes | Per-process only. Messages, reports, media and quotes have none. The client IP can be spoofed (fix proposed in PR 1 below). | S |

## 8. Planned stack migration

| Target (brief §7) | Status | Today |
| --- | --- | --- |
| Node 22 + Fastify | Not started | Bun and a custom router |
| Zod and OpenAPI | Not started | Hand-written validation |
| Prisma | Not started | Raw SQL and reviewed SQL migrations |
| `jose` | Not started | Hand-written HS256 in `apps/api/src/lib/auth.ts` |
| Next.js App Router | Done | Next 15 |
| TypeScript and Tailwind on web | In progress | 54 `.tsx` and 40 `.jsx` files. Tailwind 4 is installed. |
| Vitest and Supertest | Not started | `bun test` and `node --test` |
| Playwright E2E | Partial | `playwright-core` with a custom runner |

**Recommendation:** do not start the Fastify and Prisma migration before the pilot. It would rewrite the routes that the open stack is still changing, and Prisma would overlap with the database team's reviewed migration process. This needs an owner decision, because the brief places the migration in Sprint 0.

## 9. Proposed small PRs

None of these needs the Database team, Stripe or Shippo. They are in recommended order, and each one is independent unless noted.

| Order | PR | Why | Size |
| --- | --- | --- | --- |
| 1 | `fix/api-trusted-proxy-client-ip` | Stops spoofed `x-forwarded-for` from bypassing per-IP limits | S |
| 2 | `fix/api-escape-mail-content` | Escapes user text in every HTML email | S |
| 3 | `fix/api-mail-failure-handling` | Catches send failures and removes recipient addresses from logs | S |
| 4 | `feat/api-public-route-rate-limits` | Limits messages, reports, media and quotes. Needs PR 1. | S |
| 5 | `fix/api-media-type-check` | Checks real file content and restricts listing media URLs | S |
| 6 | `feat/email-delivered-notice` | Sends the missing delivery email | S |
| 7 | `fix/web-verification-copy` | Removes promises the product does not keep yet | S |
| 8 | `feat/search-price-filter` | Adds the briefed price filter to the API and Shop All | S |
| 9 | `perf/catalog-sql-pagination` | Filters and pages in SQL instead of memory | M |
| 10 | `feat/admin-high-volume-report` | Read-only INFORM report from existing orders, after legal confirmation | M |
| 11 | `feat/catalog-multiple-personalization` | Several personalisation fields, keeping the current API shape valid | M |
| 12 | `feat/messages-guest-reply-link` | Signed email link so guests can read and reply | M |
| 13 | `fix/api-fee-integer-math` | Calculates the fee in basis points. Payments area, so it needs two reviewers and tests. | S |
| 14 | `test/web-responsive-overflow` | Checks main pages at phone, tablet and desktop widths | S |
| 15 | `feat/web-pwa-manifest` | Adds the installable web app manifest | S |
| 16 | `ci/add-secret-scan-and-e2e` | Adds secret scanning and browser tests to CI | S |

**Merge note:** PRs 2, 4, 6 and 13 touch files the open stack also changes (`orders.ts`, `seller.ts`, `admin.ts`). `createRateLimiter`, which PR 4 would reuse, exists only in the stack, so PR 4 should wait for PR #54 or carry a small copy.

**Not on this list, because they depend on others:**

- **Database team:** password reset, email verification, INFORM enforcement, verification rejection, multi-attribute variants, collections, refund status history and structured audit data.
- **Owner decisions:** hosting, staging, monitoring accounts, the migration timing in §8 and the commission model in §2.
