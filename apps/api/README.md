# @voxbazaar/api

Bun 1.4.4 + TypeScript REST API, PostgreSQL, custom JWT/refresh-token authentication, RBAC and Stripe Connect. Existing routes and successful DTOs are preserved.

## Offline preparation and checks

From `apps/api`:

```bash
bun run db:plan
bun run db:plan:hosted  # offline only; --apply is unavailable
bun run db:seed --dry-run
bun run test:offline
bun run typecheck
```

These commands do not initialize PostgreSQL. `db:migrate` and `db:setup` default to an offline, checksummed file plan. Docker starts only the API. No startup hook runs migrations or seeds.

For configuration copy `.env.example` to a private local `.env`. Local development must explicitly use `NODE_ENV=development`. The original localhost URL and legacy local `public` schema remain defaults for existing local data when DATABASE_SCHEMA is unset; the example selects the new private `voxbazaar` schema. Existing data is never moved or adopted automatically.

Fresh private-schema setup needs separately approved manual role bootstrap and migration execution. Read [DATABASE_SUPABASE_PREPARATION.md](../../docs/DATABASE_SUPABASE_PREPARATION.md) before any connection. The teammate R1 SQL and historical public-schema SQL are reference/archive material, not migration inputs.

## Database access

Deployed environments require an explicit DATABASE_URL for `vb_app`, private schema `voxbazaar`, verified TLS and a small configurable pool (default 4). Migration execution uses only a separate MIGRATION_DATABASE_URL for `vb_migrator`, pool size 1, reserved-session advisory locking, and atomic SQL/history transactions. Direct connections and Session Pooler are configuration targets; hosted identity, TLS, startup settings and session behavior still require verification. Transaction pooling and port 6543 are refused. Do not place migration credentials in the API deployment, web/mobile settings, logs or Git.

Before any client is created, the API, migrate and seed commands also refuse:

- a database password shorter than 16 characters, or an obvious placeholder or pattern, unless the target is local loopback with NODE_ENV=development or test;
- a Supabase host without DATABASE_SSL_CA_FILE, which must be an absolute path to a file containing only PEM CA certificates (Supabase's root CA);
- NODE_TLS_REJECT_UNAUTHORIZED=0 while certificate verification is required.

Credentials in a URL must be percent-encoded. Deployed JWT_SECRET values that are patterned or contain placeholder words are rejected even when 32 characters or longer. Error messages name the setting only, never the value, host or path. Offline planning (`db:plan`, `db:plan:hosted`) does not apply these connection checks because it never connects.

The seven versioned files (0001-0007) and SHA-256 manifest are in `db/migrations`; 0005-0007 add database integrity checks adapted from R2 (see `docs/database/R2_ON_MAIN.md`). Dry-run verifies local ordering/checksums only; it does not inspect remote history. Execution requires `--apply --confirm-reviewed-migrations`, a reviewed bootstrap and separate approval. The CLI now additionally requires the enrolled Windows-native disposable target. The separate db:plan:hosted command validates only local review inputs/manifest and never imports a SQL client.

Hosted apply is the separate `db/apply-hosted.ts` executor, bound to the single pinned development project `voxbazaar-development-us-east-1`, Session pooler only. It runs only while the development-only ADMIN/TEMP trust policy record (`docs/database/policies/dev-admin-temp-acceptance.json`) is approved and inside its window (approved by the owner for 30 days from `2026-11-06T13:47:30Z`), and it requires the exact reviewed digest. Each hosted step still needs separate owner approval. See [SUPABASE_HOSTED_COMPATIBILITY.md](../../docs/SUPABASE_HOSTED_COMPATIBILITY.md) for its gates, the PUBLIC TEMP and ADMIN policy, and the approval sequence. Neither a review file nor a hosted environment flag authorizes execution. Migrations refuse unversioned private data, legacy public commerce objects, unknown history or changed checksums.

## Explicit PostgreSQL 17 compatibility profile

The existing PG16 guard and migrate/seed/reset entry points are unchanged. PG17 has a separate archive-pinned Windows profile, native evidence format and private database namespace. A profile flag, URL or port alone never authorizes SQL. The hosted planner now accepts only the pinned North Virginia (us-east-1) development project; hosted apply stays blocked until the trust policy record is approved.

After separate approval, from the repository root, the operator-only provisioner is:

~~~powershell
powershell.exe -NoProfile -NonInteractive -File apps/api/test/run-postgres17.ps1 -Run
~~~

It verifies the EDB ZIP and 68 pinned executable/DLL hashes, creates a fresh private cluster on [::1]:55432, generates synthetic credentials outside Git, runs the PG17 profile and stops only its cluster. It never registers a service or modifies PG16. Without -Run it does not connect or start a server. It requires the reviewed user-local binaries; it does not download software.

From apps/api, db:plan:pg17 is offline only; db/migrate-pg17.ts --apply --confirm-reviewed-migrations accepts only positively enrolled PG17 targets. The ordinary PG16 seed/API suite is not repointed at PG17. See [PG17 results and commands](../../docs/POSTGRESQL_17_COMPATIBILITY_RESULTS.md) for exact coverage and limitations.

## Synthetic local seed and integration tests

No account is created by the default seed command. There are no fixed seed passwords. Approved local execution generates independent 192-bit random passwords at runtime for Buyer A/B, synthetic sellers and all three staff roles. Additional catalog sellers retain existing fixture relationships. Passwords are hashed with the same Argon2id implementation as authentication. Explicit CLI credential export is exclusive, never logged, outside every Git checkout and requires a caller-reviewed private directory ACL on Windows.

Remote seeds/tests are blocked. Local seed, migration apply and integration tests now require NODE_ENV=test, LOCAL_DISPOSABLE_TEST=true, the private DISPOSABLE_DATABASE_EVIDENCE file, the exact DISPOSABLE_DATABASE_NAME, DATABASE_SCHEMA=voxbazaar, disabled external services and action-specific LOCAL_DATABASE_WRITE_APPROVAL (seed/integration/migration:<database>). Only the enrolled [::1]:55432 PostgreSQL 16 cluster is accepted. Enrollment hash/data marker, canonical paths, cluster system identifier, PID/start time, process executable/data directory and exclusive loopback listener are independently checked before constructing a SQL client; a read-only SQL identity check must pass before writes. Changing an environment variable or port alone provides no approval. See [Windows-native results and enrollment requirements](../../docs/WINDOWS_POSTGRESQL_INTEGRATION_RESULTS.md). The historical schema reset is removed; `db:reset` and `--reset` always refuse. Provision a new disposable database instead.

`test/api.test.ts` is skipped by default. Its explicit integration mode requires a separately verified, already migrated/seeded local database, matching migration history, the native enrollment evidence, a private seed credentials file and RUN_DATABASE_INTEGRATION=true. It does not migrate, seed or reset. Do not enable it against Supabase development.

## Client address and rate limits

Per-IP rate limits use the connection address. `X-Forwarded-For` is ignored by default, because a client can send any value in it.

Behind a proxy or load balancer, set `TRUSTED_PROXY_HOPS` to the number of trusted proxies in front of the API. The API then reads the entry that many places from the right of `X-Forwarded-For`. For example, use `1` for one load balancer and `2` for a CDN in front of a load balancer.

- Without this setting, every client behind a proxy shares one limit.
- Set it only when the API accepts connections from those proxies alone. Otherwise a client can connect directly and choose its own address.
- The value must be a whole number, 0 or greater. The API refuses to start on any other value.
- If the header has no valid address at that position, the API uses the connection address.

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
