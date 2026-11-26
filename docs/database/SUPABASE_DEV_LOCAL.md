# Local API against the Supabase development database

The Supabase dev project is already migrated (0001–0014) by the DB team. This setup only **connects** to it as `vb_app`. It never runs migrations, seeds or any other writes outside normal API requests.

## Setup

1. Copy `apps/api/.env.supabase.example` to `apps/api/.env.supabase`. The copy is git-ignored by `.env.*`.
2. Fill in the real values from the password manager. Never paste them into chats, issues or logs.
3. Download the Supabase root CA (PEM). Keep it outside the repo, and set `DATABASE_SSL_CA_FILE` to its absolute path.
4. Run `corepack pnpm dev:supabase`. This starts:
   - the API with only `.env.supabase` loaded (`bun --env-file`; `apps/api/.env` is ignored), bound to `127.0.0.1`/`::1`;
   - the web app on :3000, which proxies `/api` to `http://localhost:4000`.

## Filling in .env.supabase with the setup script

Run `corepack pnpm --filter @voxbazaar/api setup:supabase` in a real terminal.

1. The script asks for the project ref, the Session pooler host and the absolute path to the Supabase CA file.
2. It reads the `vb_app` password with echo off.
3. It generates `JWT_SECRET` itself.
4. It builds `DATABASE_URL` (`vb_app.<ref>`, port 5432, percent-encoded password, no query parameters).
5. It checks the result with the API's own `loadDatabaseConfig` and connection-safety rules.
6. It writes `apps/api/.env.supabase` (mode 600) by copying the structure of `.env.supabase.example`.

If the file already exists, the script asks before overwriting it. It never prints a value; it prints only `OK` or `FAILED: <check>`, for example `FAILED: ca-file-exists`.

Variables already set in your shell take precedence over the file (Bun does not override them). Before running `dev:supabase`, make sure `DATABASE_URL` and the other `DATABASE_*` variables are not set in your shell.

## Required variables

| Variable | Value | Enforced by |
| --- | --- | --- |
| `NODE_ENV` | `development` | Loopback-only listener (`listen.ts`); dev JWT and cookie defaults (`env.ts`) |
| `DATABASE_URL` | `vb_app.<ref>` on the Session Pooler, port 5432, password percent-encoded | `database-config.ts`: the `vb_app` role is required; 6543 is refused; only `sslmode` is allowed as a parameter |
| `DATABASE_CONNECTION_MODE` | `session` | `database-config.ts` |
| `DATABASE_SCHEMA` | `voxbazaar` | `database-config.ts` (`public` is refused for hosted databases) |
| `DATABASE_SSL_MODE` | `verify-full` (also the default for non-loopback hosts) | `database-config.ts` |
| `DATABASE_SSL_CA_FILE` | Absolute path to the Supabase root CA | `database-client.ts`: required for Supabase hosts |
| Password | At least 16 random characters | `database-client.ts` |
| `MIGRATION_DATABASE_URL`, `MAIL_WORKER_DATABASE_URL` | Empty | Separation of roles |
| `NODE_TLS_REJECT_UNAUTHORIZED` | Unset (never `0`) | `database-client.ts` |

Optional variables:

- `JWT_SECRET`: recommended, because sessions are stored in a shared database.
- `PORT`, `CORS_ORIGINS`, `WEB_URL`, `PUBLIC_API_URL`: the defaults work as they are.

Payments, mail, media and the payment monitor stay disabled.


## Signing in and first data (after H9)

Sign in to Marketplace Admin with the Super Admin created in H7 (password + authenticator code).

### Demo data in one step

With `dev:supabase` already running, in a second terminal:

```
corepack pnpm --filter @voxbazaar/api demo:populate
```

It refuses to run against anything but the local API on loopback, asks for the Super Admin email, password and authenticator code (hidden, never stored), and then, through the normal API routes only:

1. adds the four categories, skipping any that already exist;
2. creates `demo-seller@example.com` with an Open Your Shop application (city and state only) and approves it as the Super Admin;
3. adds 6 published listings across the categories, each with a generated placeholder photo, because the API requires at least one;
4. creates `demo-buyer@example.com`.

Re-running it is safe: it skips whatever is already there. It prints counts, then the two demo logins once. Those random passwords are printed only at that moment and are written nowhere, so copy them. On a re-run it cannot sign in as an existing demo seller, so it asks for that account's password and skips the listings if you leave it empty.

No orders are created: place one yourself in the browser.

### Doing it by hand instead

1. **Categories.** In Marketplace Admin -> Categories, add Home & Living, Kitchen & Dining, Jewelry & Accessories, and Art & Decor.
2. **Settings and tax rates.** No rows are needed; the built-in defaults apply. Change them later in Marketplace Admin -> Settings if needed.
3. **Optional test content.** Open a shop through Open Your Shop, approve it in Marketplace Admin, then add listings in My Shop Dashboard.
