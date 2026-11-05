# @voxbazaar/api

TypeScript API on the **Bun** runtime with **PostgreSQL**. No web framework: a small router (`src/lib/http.ts`), Bun's built-in Postgres driver, Bun password hashing (argon2id) and Bun's S3 client. External services (Stripe, Resend, R2) are called over HTTPS.

## Run locally

```bash
# 1. Postgres 15+ running (Docker: docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=voxbazaar postgres:16)
cp .env.example .env
# Review the loopback DATABASE_URL in .env, then explicitly set
# VOXBAZAAR_ALLOW_LOCAL_DATABASE_WRITE=1 for this local setup command.
bun run db:setup     # local tables + fixture accounts, never a hosted database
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

## Supabase development connectivity (separate approval required before connecting)

Keep `DATABASE_URL` and `SUPABASE_CA_CERT_PATH` only in the private external `database.env` file.
Use an absolute CA path, preferably forward slashes on Windows, and percent-encode special
characters in URL credentials. Do not copy the file or its values into this repository.
The Bun SQL architecture and existing local URL fallback are preserved. Supabase requires
CA-backed certificate/hostname verification; insecure TLS modes, URL override parameters and
Supabase transaction pooling on 6543 are refused. Use the dashboard's exact direct or Session
Pooler endpoint. A missing/unreadable/invalid CA fails with a sanitized error, never a TLS bypass.

From `apps/api`, first validate configuration without constructing any SQL client:

```powershell
$privateEnv = Join-Path $env:USERPROFILE '.voxbazaar-private\supabase-development\database.env'
bun --no-env-file --env-file="$privateEnv" scripts/verify-database.ts --check-config
```

Errors report fixed categories (missing variable, invalid URL, missing/unreadable CA or unsupported
TLS settings) without displaying values. A configuration-only pass does not verify a live TLS handshake.

Only **after explicit connection approval**, run the separate verifier:

```powershell
bun --no-env-file --env-file="$privateEnv" scripts/verify-database.ts --run
```

This loads the external file with Bun's supported flag, executes only `SELECT 1`, then closes
the one-client pool. Without `--run` it does not connect. TLS/driver errors are sanitized and
never retried insecurely. This does not verify application schemas, role permissions or payment
safety, and does not authorize starting a write-capable API or executing migrations/seeds.

The later backend development command, only after separate API/target readiness approval, is:

```powershell
bun --no-env-file --env-file="$privateEnv" --watch src/index.ts
```

Do not run `db:setup`, migration/seed/reset commands or the existing end-to-end `api.test.ts`
with Supabase credentials. The existing end-to-end suite resets its target. Offline configuration
tests alone can be run with `bun --no-env-file test ./test/database-tls.test.ts`; they inject
fake clients and never load the private environment file or contact any database.

## Production configuration and safe local tooling

Only explicit NODE_ENV=development or NODE_ENV=test enables local configuration fallbacks. Production, staging, preview, unset, and unknown modes require independent JWT_SECRET signing material of at least 32 UTF-8 bytes; known defaults, placeholders, repetitive and obvious sequence values are refused before database configuration or client creation. Use at least 32 cryptographically random bytes of entropy; a length check is not an entropy guarantee. Never label a deployed service as development to bypass validation.

Nonlocal operation requires an explicit DATABASE_URL, a dedicated application role, independent authentication of at least 16 UTF-8 bytes, and verified TLS. Remote hosts require strong authentication even in development. Local defaults are allowed only for explicit development/test mode on loopback. Administrator roles are refused in nonlocal modes. Actual hosted provisioning and deployment remain separate work.

Legacy db:migrate, db:seed and db:setup now require explicit development/test mode, VOXBAZAAR_ALLOW_LOCAL_DATABASE_WRITE=1, and an explicit loopback PostgreSQL URL with a safe database name and no query/fragment overrides. They verify the connected database and server address before writing. They refuse production/staging/preview/unset modes before creating a client. They do not apply Database R2.

db:reset is only for disposable tests: NODE_ENV=test and VOXBAZAAR_ALLOW_LOCAL_DATABASE_RESET=1 are also required. The database name must have a _test or _test_<suffix> ending within the 48-byte name limit. A nonexistent target is created and marked by the tool; an existing unmarked target is refused and never adopted. Only a tool-marked target can later be recreated. Do not manually mark a valuable database. Use a fresh unique target instead. Fixed demonstration accounts remain available only through these explicit local paths; previously created real accounts still need owner review.

## Tests

Run offline regression checks without environment-file loading:

    bun run test:security

Ordinary bun test runs offline tests and skips the database suite unless VOXBAZAAR_ALLOW_API_DATABASE_TESTS=1 is explicitly set. That opt-in still requires every local-write/reset guard above; a test-looking name alone never authorizes replacing an existing database.

The recommended end-to-end runner creates a fresh, identity-proven, loopback-only PostgreSQL cluster. Set VBX_PG_BIN to the bin directory of an installed PostgreSQL 15+ distribution, then run:

    bun run test:api:isolated

It generates ephemeral authentication, ignores existing DATABASE_URL/provider credentials, proves cluster name/data directory/address/port, checks foreign-database refusal and local migrate/seed/reset behavior, runs all 13 original API tests, compares database/role inventories, then stops and removes only its marked temporary cluster. It needs permission to start local PostgreSQL processes and must run as an OS user supported by initdb. It never uses a shared server or Supabase. API upload tests may create ignored local fixture uploads. Raw database/child output and credentials are never printed.

CI uses its own disposable PostgreSQL service and a run-specific absent test database. Write/reset/test approvals are scoped to the test step; they are not production environment settings.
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

Build from the repo root with the normal workspace build command and start the API with its start script. Set NODE_ENV=production and independent secrets through the deployment secret manager. Legacy migration/seed/reset commands are local-only and must not run during deployment. A reviewed hosted migration runner, production service configuration and payment readiness require separate deployment work; they are not prerequisites for publishing source to the private repository.

The in-memory auth rate limiter assumes a single instance; use a shared store (Redis) before scaling out.
