# @voxbazaar/api

Bun 1.4.4 + TypeScript REST API, PostgreSQL, custom JWT/refresh-token authentication, RBAC and Stripe Connect. Existing routes and successful DTOs are preserved.

## Offline preparation and checks

From `apps/api`:

```bash
bun run db:plan
bun run db:seed --dry-run
bun run test:offline
bun run typecheck
```

These commands do not initialize PostgreSQL. `db:migrate` and `db:setup` default to an offline, checksummed file plan. Docker starts only the API. No startup hook runs migrations or seeds.

For configuration copy `.env.example` to a private local `.env`. Local development must explicitly use `NODE_ENV=development`. The original localhost URL and legacy local `public` schema remain defaults for existing local data when DATABASE_SCHEMA is unset; the example selects the new private `voxbazaar` schema. Existing data is never moved or adopted automatically.

Fresh private-schema setup needs separately approved manual role bootstrap and migration execution. Read [DATABASE_SUPABASE_PREPARATION.md](../../docs/DATABASE_SUPABASE_PREPARATION.md) before any connection. The teammate R1 SQL and historical public-schema SQL are reference/archive material, not migration inputs.

## Database access

Deployed environments require an explicit DATABASE_URL for `vb_app`, private schema `voxbazaar`, verified TLS and a small configurable pool (default 4). Migration execution uses only a separate MIGRATION_DATABASE_URL for `vb_migrator`, pool size 1, reserved-session advisory locking, and atomic SQL/history transactions. Direct connections and Session Pooler are supported; transaction pooling and port 6543 are refused. Do not place migration credentials in the API deployment, web/mobile settings, logs or Git.

The four versioned files and SHA-256 manifest are in `db/migrations`. Dry-run verifies local ordering/checksums only; it does not inspect remote history. Execution requires `--apply --confirm-reviewed-migrations`, a reviewed bootstrap and separate approval. Migrations refuse unversioned private data, legacy public commerce objects, unknown history or changed checksums.

## Synthetic local seed and integration tests

No account is created by the default seed command. There are no fixed seed passwords. Approved local execution generates independent 192-bit random passwords at runtime for Buyer A/B, synthetic sellers and all three staff roles. Additional catalog sellers retain existing fixture relationships. Passwords are hashed with the same Argon2id implementation as authentication. Explicit CLI credential export is exclusive, never logged, outside every Git checkout and requires a caller-reviewed private directory ACL on Windows.

Remote seeds/tests are blocked. Local writes require an exact DISPOSABLE_DATABASE_NAME, loopback port 5432, DATABASE_SCHEMA=voxbazaar, disabled external services, and action-specific LOCAL_DATABASE_WRITE_APPROVAL. The historical schema reset is removed; `db:reset` and `--reset` always refuse. Provision a new disposable database instead.

`test/api.test.ts` is skipped by default. Its explicit integration mode requires a separately verified, already migrated/seeded local database, matching migration history, a private seed credentials file and RUN_DATABASE_INTEGRATION=true. It does not migrate, seed or reset. Do not enable it against Supabase development.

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

Checkout and payout onboarding fail closed without complete Stripe configuration. Real payments require PAYMENT_SAFETY_ENABLED after separately approved database/privilege verification. Local no-charge fixtures require explicit opt-in and cannot authorize deployed fulfillment.

Existing durable webhook, transfer and refund recovery behavior is retained. Read the API contract and payment-safety documents for reconciliation holds, recovery limits and remaining financial release blockers. This database preparation does not establish production payment readiness.
