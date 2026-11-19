# Web app tests

Tests for `apps/web`, written with Node's built-in test runner (`node:test`). There's no extra test framework. Browser tests use `playwright-core`, a pinned dev dependency (1.48.2). It downloads no browsers; it drives an installed Chrome.

## Kinds of tests

| Folder | Kind | Needs | What it proves | What it doesn't prove |
| --- | --- | --- | --- | --- |
| `unit/` | Unit | Node 22+ | Session refresh (one at a time, Web Locks across tabs, retry after 401), safe sign-in redirects, error wording, demo-accounts guard | Anything in a browser or the API |
| `contract/` | Contract | Node 22+ | Every web API call maps to a route of the committed backend; every error code the UI handles exists there; the test fixture returns the backend's response fields | That the running API behaves this way |
| `e2e/` | **Mock-backed** browser | A production build, `playwright-core`, Chrome | How the real UI behaves against the in-memory fixture API: sign-in and sessions, buyer, seller and admin flows, error states, request bodies | Backend authorization, PostgreSQL, Stripe. **Not end-to-end integration.** |
| `integration/` | Real backend | A running API with PostgreSQL, synthetic seed accounts | What the API itself allows: privacy, tenant isolation, suspended sellers, staff roles, concurrent saves, three-maker orders | Card payments (no payment is ever confirmed) |

What needs orders from the API: in `integration/`, the three-maker *order* check, and the Buyer B order created for the privacy check when Buyer B has none. They need either Stripe test mode or the API's explicit local no-charge mode (`ALLOW_UNPAID_TEST_ORDERS=true`). Without either, they report themselves as skipped. Nothing here confirms a payment.

## Running

From `apps/web`:

```
pnpm test               # unit + contract (no browser, no network)
pnpm build:e2e          # e2e-only build: API_URL unset (proxies /api to the fixture on localhost:4000) and a fake Stripe key
pnpm test:e2e           # mock-backed browser tests (refuses a plain `pnpm build`)
pnpm test:integration   # skipped unless configured, see below
```

The browser tests need:

- port 4000 free (the fixture API listens there);
- a web server on `VB_WEB_URL` (default `http://127.0.0.1:3100`), which they start from the build if nothing is running;
- `playwright-core` from `pnpm install`. `VB_PLAYWRIGHT_PATH` can point at another copy's package folder instead;
- Chrome: `VB_CHROME_PATH`, the default Windows install path, or Playwright's `chrome` channel. Use `VB_CHROME_PATH` (and `VB_PLAYWRIGHT_PATH` if needed) where no compatible Chrome is found automatically.

If something is missing, each browser suite is skipped and says why.

### Running against a local backend (`integration/`)

These checks call a real API with PostgreSQL behind it. Nothing in them confirms a payment.

**1. Backend.** This is owned by `apps/api`; see its README and `docs/DATABASE_SUPABASE_PREPARATION.md`. You need a disposable local PostgreSQL database, migrated and seeded with the API's own approved scripts. The seed generates the synthetic accounts and writes their passwords to a private credentials file outside every Git checkout.

Settings that matter to the web app:

- `NODE_ENV=development`, `DATABASE_SCHEMA=voxbazaar`.
- `CORS_ORIGINS` isn't needed, because the web proxies `/api`. In development the refresh cookie (`vb_refresh`, httpOnly, `Path=/api/auth`) is `SameSite=Lax` and not `Secure`, which works on `http://localhost`.
- Payments:
  - Leave `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` empty.
  - With payments off, checkout and payout setup answer 503, and the web says so: no order is placed and the bag is kept.
  - `ALLOW_UNPAID_TEST_ORDERS=true` (development or test only) switches on the API's no-charge test orders. Those orders are needed for the order checks below.

**2. Web against that API.** The `/api` destination is baked in at build time, so rebuild whenever `API_URL` changes:

```
API_URL=http://localhost:4000 pnpm --filter @voxbazaar/web build      # PowerShell: $env:API_URL = 'http://localhost:4000'
pnpm --filter @voxbazaar/web start                                      # http://localhost:3000
```

- **Proxy:** the browser calls `/api/*` on the web's own origin, and Next.js forwards it to `API_URL`, so the session cookie is first-party.
- **Other variables:** leave `NEXT_PUBLIC_API_URL` empty. For this real-API build, leave `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` empty while the API has no Stripe keys; when it does, the two must be the same mode (`pk_test` with `sk_test`).
- **Not for the mock-backed e2e build.** `pnpm build:e2e` (`scripts/build-e2e.mjs`) sets the obviously fake key `pk_test_e2e_placeholder_not_a_real_key`, through that one build's environment only. The checkout suites can then reach the payment step, where they stub `window.Stripe` offline. The key is in no `.env` file, and Stripe would reject it. Never deploy an e2e build; `pnpm build` and `pnpm dev` stay unchanged (with no key, checkout reports that secure payment is unavailable).
- **Port clash:** the mock-backed `test:e2e` needs port 4000 free, so don't run it while the API is listening there.

**3. Real-API checks.**

```
VB_INTEGRATION_API_URL=http://localhost:4000          # the API itself, not the web app
VB_INTEGRATION_ACCOUNTS=C:\private\voxbazaar-seed.json # absolute path, outside the repository
pnpm --filter @voxbazaar/web test:integration          # read-only checks
VB_INTEGRATION_ALLOW_WRITES=1 pnpm --filter @voxbazaar/web test:integration   # plus data-changing checks
```

**Accounts file.** Either of these:

- The seed's credentials file as written: an array of `{ id, email, password, role, staff }`. The tests map it themselves:

  | Role in the tests | Seed account |
  | --- | --- |
  | Buyer A, Buyer B | `usr_buyer_a`, `usr_buyer_b` |
  | Seller A, Seller B | the first two sellers by email |
  | Spare seller | the last seller by email |
  | Moderator, Support, Super Admin | the staff accounts |

- An object keyed by role: `buyerA`, `buyerB`, `sellerA`, `sellerB`, `moderator`, `support` and `superAdmin` are required; `sellerSuspended` and `sellerSpare` are optional. Each entry has `email` and `password`.

Never commit either file.

| Check | Read-only | With `VB_INTEGRATION_ALLOW_WRITES=1` |
| --- | --- | --- |
| Single-use refresh tokens | yes | |
| Buyer A can't see Buyer B's order | if Buyer B already has an order | Buyer B places one first (needs test orders) |
| Seller A can't read Seller B's product | yes | plus edit and delete attempts |
| Suspended seller is read-only | with `sellerSuspended` | the spare seller's shop is suspended, checked, then reinstated |
| Staff role matrix and moderator stats (D6) | yes | |
| Concurrent product saves (200 / 409, missing version 422) | | yes |
| Three-maker quote | yes | plus an unpaid three-maker order (needs test orders) |

**Guards:**

- Production (`voxbazaar.com`) and Supabase hosts are always refused.
- Writes run only when the API is on loopback (`localhost`, `127.0.0.1` or `::1`).
- A check that lacks data or configuration reports itself as skipped and says why.

## The fixture API (`support/fixture-api`)

The fixture API is **test data only**. It answers `/api/*` with synthetic data in the response shapes of the committed backend. It listens on loopback only.

Its catalog (`catalog.json`) is a snapshot owned by the tests, so changes to the API seed never break them:

- It holds shops, products, categories and states only, with no accounts.
- Every image is an inline placeholder, so the browser tests make no network requests.

Regenerate it on purpose with `node tests/support/fixture-api/snapshot-catalog.mjs`.

It models the rules the UI depends on:

- sessions with single-use refresh tokens, and access tokens that can expire;
- order ownership and guest access keys;
- listing versions (`updatedAt`, 409 `PRODUCT_CHANGED`);
- validation;
- payments switched off.

It doesn't enforce staff or shop authorization like the API. That is what `integration/` is for.

Its accounts are all `@example.com`, and its single password is a fixture string, not a credential.

## Keeping the contract current

`contract/backend-routes.generated.json` is generated from a **committed** backend revision. It never reads a working tree:

```
node tests/contract/extract-backend-contract.mjs <git-ref>
```

`contract/backend-dtos.json` lists the response and request fields, reviewed by hand against the mappers it cites. Update both when the backend contract changes.
