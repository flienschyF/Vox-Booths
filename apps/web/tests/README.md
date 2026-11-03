# Web app tests

Tests for `apps/web`, written with Node's built-in test runner (`node:test`). There's no extra test framework. Browser tests use `playwright-core`, a pinned dev dependency (1.48.2). It downloads no browsers; it drives an installed Chrome.

## Kinds of tests

| Folder | Kind | Needs | What it proves | What it doesn't prove |
| --- | --- | --- | --- | --- |
| `unit/` | Unit | Node 22+ | Session refresh (one at a time, Web Locks across tabs, retry after 401), safe sign-in redirects, error wording, demo-accounts guard | Anything in a browser or the API |
| `contract/` | Contract | Node 22+ | Every web API call maps to a route of the committed backend; every error code the UI handles exists there; the test fixture returns the backend's response fields | That the running API behaves this way |
| `e2e/` | **Mock-backed** browser | A production build, `playwright-core`, Chrome | How the real UI behaves against the in-memory fixture API: sign-in and sessions, buyer, seller and admin flows, error states, request bodies | Backend authorization, PostgreSQL, Stripe. **Not end-to-end integration.** |
| `integration/` | Real backend | A running API with PostgreSQL, synthetic seed accounts | What the API itself allows: privacy, tenant isolation, suspended sellers, staff roles, concurrent saves, three-maker orders | Card payments (no payment is ever confirmed) |

What needs Stripe test mode: only the three-maker *order* check in `integration/`. Without Stripe test keys, the API's explicit local no-charge mode is needed. Otherwise it reports itself as skipped. Nothing here confirms a payment.

## Running

From `apps/web`:

```
pnpm test               # unit + contract (no browser, no network)
pnpm build              # once, with API_URL unset: the build proxies /api to the fixture on localhost:4000
pnpm test:e2e           # mock-backed browser tests
pnpm test:integration   # skipped unless configured, see below
```

The browser tests need:

- port 4000 free (the fixture API listens there);
- a web server on `VB_WEB_URL` (default `http://127.0.0.1:3100`), which they start from the build if nothing is running;
- `playwright-core` from `pnpm install`. `VB_PLAYWRIGHT_PATH` can point at another copy's package folder instead;
- Chrome: `VB_CHROME_PATH`, the default Windows install path, or Playwright's `chrome` channel. Use `VB_CHROME_PATH` (and `VB_PLAYWRIGHT_PATH` if needed) where no compatible Chrome is found automatically.

If something is missing, each browser suite is skipped and says why.

### Real-backend checks (`integration/`)

```
VB_INTEGRATION_API_URL=http://localhost:4000      # the API, not the web app; production hosts are refused
VB_INTEGRATION_ACCOUNTS=/path/outside/the/repo/accounts.json
VB_INTEGRATION_ALLOW_WRITES=1                     # optional: data-changing checks, disposable databases only
```

`accounts.json` holds the synthetic seed accounts (`buyerA`, `buyerB`, `sellerA`, `sellerB`, `sellerSuspended`, `moderator`, `support`, `superAdmin`), each with `email` and `password`. Never commit it.

Read-only checks cover the staff role matrix, order privacy, cross-shop reads, the moderator stats rule (D6), single-use refresh tokens and the three-maker quote. With writes allowed, these also run:

- cross-shop edit and delete attempts;
- suspended-seller writes;
- two concurrent product saves;
- one unpaid three-maker order.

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
