# Hosting and staging plan

**Status:** proposal (documentation only). No accounts, keys or hosted calls are part of this document. **Date:** 2026-11-24. **Base:** `main` at `333586f`.

**Sources:**
- `docs/VoxBazaar-Project-brief  (1).md` §7 (hosting: Vercel for web; Railway, Render or Fly.io in US East for the API; Neon, Supabase or RDS for the database; Sentry and PostHog);
- `apps/api/.env.example`, `apps/api/src/lib/env.ts`, `database-config.ts`, `src/index.ts`, `src/routes/misc.ts`, `src/jobs/*`;
- `apps/web/.env.example`, `apps/web/next.config.*`;
- `docs/SUPABASE_HOSTED_COMPATIBILITY.md`, `docs/PAYMENT_MONITORING_M3_RUNBOOK.md`;
- `docs/database/migrations/OPERATOR_STEPS_0008_0013.md`, `docs/database/rollback/`.

Statements about providers' plans, prices, limits and behaviour are marked **(verify)**. They must be checked against each provider's current terms before an account is opened.

## 1. Environments

| | Local | Staging | Production |
| --- | --- | --- | --- |
| **Purpose** | Development and the disposable test databases | End-to-end testing with Stripe TEST mode and synthetic data; owner and seller demos | Real buyers and sellers |
| **Web** (Next.js) | `localhost:3000` | Vercel project `voxbazaar-staging`, protected by Vercel deployment protection or a password **(verify** plan support**)** | Vercel project `voxbazaar` on the owner's domain |
| **API** (Bun) | `localhost:4000` | One container in **US East**: Railway, Render or Fly.io (owner decision, §8) | Same provider as staging, separate service, US East, at least 2 instances once traffic warrants **(verify** pricing**)** |
| **Scheduled jobs** (§3) | Run by hand (`--run`) | The same image as the API, run as scheduled one-off commands on the API host, or as GitHub Actions on a schedule **(verify** host cron support**)** | Same as staging, with alerting |
| **Database** | Windows PG16 disposable cluster on `[::1]:55432` (tests); local Postgres for `pnpm dev` | Supabase **development** project `voxbazaar-development-us-east-1` (us-east-1), via the Session Pooler | Separate Supabase project on a paid plan with backups (§7) **(verify)**, or RDS. Never the staging project. |
| **Mail** | Printed to the console | Resend with a verified sender **subdomain** (for example `mail-staging.<domain>`) **(verify)** | Resend, production sender domain |
| **Media** | `apps/api/uploads` | S3 or R2 bucket `voxbazaar-staging-media` | Separate bucket |

**What each environment must never contain:**

| Environment | Never |
| --- | --- |
| Local | Live or production keys of any provider; production or staging data dumps; real customer addresses |
| Staging | **Live Stripe keys** (`sk_live_`, `rk_live_`): the #59 lock refuses anything but `sk_test_`/`rk_test_`. **Live Shippo tokens** (only `shippo_test_`, per #89). **Production data** or copies of it, and real buyer or seller personal data (synthetic `@example.test` accounts only). Production mail domains or DNS records. `ALLOW_UNPAID_TEST_ORDERS` (it's ignored outside local anyway). |
| Production | Test keys mixed with live keys; seed or demo data (`db:seed`, demo orders); `NODE_ENV=development`/`test`; migration credentials in the API service |
| All | Secrets in Git, chat, email, tickets, screenshots or logs (§5) |

**Vercel plan:** Vercel's free **Hobby** plan is for personal, **non-commercial** use **(verify** current terms**)**. A marketplace that takes commission is commercial, so production (and probably staging, since it belongs to a business) needs a **Pro** team plan **(verify** price and seats**)**.

## 2. API runtime needs (from the code on `main`)

### 2.1 Environment variables

"Secret" = goes only into the provider's secret store (§5). "Config" = not secret, but still set per environment.

| Variable | Kind | Staging value or rule (enforced by `env.ts` / `database-config.ts` outside local) |
| --- | --- | --- |
| `NODE_ENV` | Config | `production` (anything except `development`/`test` counts as deployed and turns on all the checks below). Staging uses `production` too. |
| `PORT` | Config | The port the host injects (default 4000) |
| `API_HOST` | Config | **Required outside local** (#94): for example `0.0.0.0` in a container behind the host's edge. Without it the API refuses to start (§2.3). |
| `DATABASE_URL` | **Secret** | `vb_app` through the Session Pooler (`aws-0-us-east-1.pooler.supabase.com:5432`). Password 16+ random characters, percent-encoded. Must differ from `MIGRATION_DATABASE_URL`. |
| `DATABASE_SCHEMA` | Config | `voxbazaar` |
| `DATABASE_POOL_MAX` | Config | `4` per instance (keep the total under the pooler's limit **(verify)**) |
| `DATABASE_IDLE_TIMEOUT_SECONDS`, `DATABASE_CONNECT_TIMEOUT_SECONDS` | Config | `30`, `10` |
| `DATABASE_CONNECTION_MODE` | Config | `session` (transaction pooling on 6543 is refused) |
| `DATABASE_SSL_MODE` | Config | Empty (= `verify-full` outside local loopback) |
| `DATABASE_SSL_CA_FILE` | Config (file) | Absolute path to the Supabase root CA PEM shipped in the image or mounted. It's a public certificate, not a secret. |
| `MIGRATION_DATABASE_URL` | **Secret** | **Never set on the API service.** Only in the operator or CI migration environment (§4). |
| `MAIL_WORKER_DATABASE_URL` | **Secret** | Mail worker only (#93): the `vb_mailer` login, separate from the API and migration URLs. **Never set on the API service.** |
| `PUBLIC_API_URL` | Config | The API's public https URL |
| `WEB_URL` | Config | The staging web URL (used in mail links) |
| `CORS_ORIGINS` | Config | Exact https origins of the web app, no `*`, no path (§2.5) |
| `MEDIA_URL_ALLOWLIST` | Config | Extra https media origins (for example the bucket's public URL) |
| `TRUSTED_PROXY_HOPS` | Config | See §2.2 |
| `JWT_SECRET` | **Secret** | 32+ random characters, never a placeholder. Different per environment. |
| `COOKIE_SECURE` | Config | `true` (required outside local) |
| `COOKIE_SAMESITE` | Config | `Lax` when the browser calls `/api` on the web's own domain through the Vercel rewrite (recommended, §2.5). `None` only if the web calls the API cross-site. |
| `STRIPE_SECRET_KEY` | **Secret** | `sk_test_…` or `rk_test_…` only, in staging |
| `STRIPE_WEBHOOK_SECRET` | **Secret** | `whsec_…` from the staging test-mode webhook endpoint |
| `STRIPE_TEST_PUBLISHABLE_KEY`, `STRIPE_TEST_ACCOUNT_ID` | Config | The test bundle checked by `assertStripeTestConfig` |
| `STRIPE_TEST_CREDENTIAL_DIGEST` | Config | The owner-pinned SHA-256 of that bundle (integrity, not a secret) |
| `PAYMENT_SAFETY_ENABLED`, `CONNECT_ONBOARDING_SAFETY_ENABLED`, `PAYMENT_MONITOR_ENABLED` | Config | `false` until each separate activation approval; then `true` in staging first |
| `PAYMENT_MONITOR_WARN_MINUTES`, `_RECONCILE_MINUTES`, `_RECHECK_MINUTES` | Config | `60`, `180`, `15` (worker only; reconcile ≥ reservation + 30) |
| `ALLOW_UNPAID_TEST_ORDERS` | Config | Not set (ignored outside local) |
| `CHECKOUT_RESERVATION_MINUTES` | Config | `60` |
| `CHECKOUT_RATE_LIMIT_PER_IP`, `CHECKOUT_RATE_LIMIT_PER_IDENTITY` | Config | See §2.2 |
| `RESEND_API_KEY` | **Secret** | The staging Resend key (sending only, restricted to the staging domain **(verify** key scopes**)**) |
| `MAIL_FROM` | Config | An address on the verified staging sender domain |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_PUBLIC_BASE_URL` | Config | Staging bucket |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | **Secret** | Bucket-scoped key |
| `LOCAL_DISPOSABLE_TEST`, `DISPOSABLE_DATABASE_*`, `LOCAL_DATABASE_WRITE_APPROVAL`, `RUN_DATABASE_INTEGRATION`, `SEED_CREDENTIALS_FILE` | Local only | **Never set in staging or production** |

**Web (Vercel) variables** (`apps/web/.env.example`):
- `API_URL` (config): the API's URL, used for the `/api/*` and `/uploads/*` rewrites and server-side fetches.
- `NEXT_PUBLIC_API_URL`: empty, so the browser calls `/api` on the same domain.
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`: `pk_test_…` in staging. It's public by design, but staging must never hold a `pk_live_` key.
- `NEXT_PUBLIC_SITE_URL`.
- `NEXT_PUBLIC_SHOW_DEV_ACCOUNTS=false`.

No secret may use the `NEXT_PUBLIC_` prefix.

### 2.2 `TRUSTED_PROXY_HOPS` for the chosen host
Per-IP rate limits use the connection address and ignore `X-Forwarded-For` while this is `0` (#77). On staging, the request path is browser → Vercel rewrite → the API host's edge or load balancer → API. So:
- Count the proxies that **append** to `X-Forwarded-For` on that path, and set `TRUSTED_PROXY_HOPS` to that number. Vercel plus the host edge would be 2 **(verify** with a staging probe: log only the hop count, never addresses**)**.
- The API must accept connections **only from those proxies**: the host's private networking or edge, never a public port that bypasses it. Vercel's outgoing addresses aren't fixed on standard plans **(verify)**, so an IP allowlist on the API isn't practical. Rely on the host edge and on per-identity limits.
- Until the hop count is verified, keep `TRUSTED_PROXY_HOPS=0`. Raise `CHECKOUT_RATE_LIMIT_PER_IP` (every buyer may share a proxy address) and rely on `CHECKOUT_RATE_LIMIT_PER_IDENTITY`.

### 2.3 Binding to localhost in local mode
**Done in #94.** Without a hostname, Bun answered on every interface, even in local mode (confirmed on a development machine). Since #94:
- `NODE_ENV=development`/`test`: the API listens on `127.0.0.1` and `::1` only, and refuses a non-loopback `API_HOST`;
- anywhere else: `API_HOST` is **required** and used as given (for example `0.0.0.0` in a container behind the host's edge).

### 2.4 Health checks and caching
- **Health:** `GET /api/health` runs `select 1` and returns `{ ok: true }`. It is the host's readiness and liveness check. It fails when the database is unreachable, so the host should restart or alert, not route traffic. Check every 30 s and restart after 3 failures **(verify** host options**)**. A separate shallow liveness route isn't on `main`. Add one only if the database health check causes restart loops during a database incident.
- **Cache-Control on `main`:**
  - `no-store` on `/api/admin/mfa/*` and on any response that carries a one-time credential (`ctx.noStore`);
  - `public, max-age=31536000, immutable` (plus `nosniff`) on `/uploads/*` files.
- **Rule for the CDN:** Vercel must **not cache `/api/*`**. Rewrites to an external URL aren't cached unless the response says so **(verify)**. Add a check in the staging smoke test that `/api/auth/*` and `/api/me`-type responses aren't served from cache. Only `/uploads/*`, static assets and the manifest may be cached.

### 2.5 CORS origins for web
- **Recommended:** the browser calls `/api` on the web's own origin through the Vercel rewrite. The refresh cookie is then first-party, and `COOKIE_SAMESITE=Lax` works.
- `CORS_ORIGINS` still lists the exact web origins, for direct calls and Expo web: for example `https://staging.<domain>` and the Vercel staging domain.
- **Never** list wildcard preview URLs (`*.vercel.app`): the API allows credentials, and `env.ts` refuses `*`. Preview deployments use the rewrite instead, or no API.

## 3. Scheduled jobs

All jobs are explicit operator commands on `main` (`--run`). Neither the API nor the migration runner ever starts them. The scheduler runs them with the API's image and a **runtime** credential, never `MIGRATION_DATABASE_URL`.

| Job | Command | Frequency (proposal) | Database role | If it stops |
| --- | --- | --- | --- | --- |
| **Expire checkout reservations** | `bun src/jobs/expire-checkout-reservations.ts --run` | Every **5 min** (reservations last 60 min) | `vb_app` (runtime `DATABASE_URL`); calls Stripe in TEST mode under the #59 lock | Unpaid checkouts keep holding stock, so listings show sold out. Nothing is lost or overcharged. Stock comes back when the job runs again. |
| **Monitor payments** | `bun --no-env-file src/jobs/monitor-payments.ts --run` | Every **1 min** (runbook: "initial schedule every minute") | `vb_app` only: the job refuses migration credentials and checks that `current_user` is `vb_app` with no elevated membership. Database only, no provider calls. | Unresolved payments aren't escalated. The runbook pages after **3 missed runs**. The job is behind `PAYMENT_MONITOR_ENABLED`. |
| **Seller transfer recovery** | `bun src/jobs/recover-transfers.ts --run` | Every **15 min** | `vb_app`; looks up Stripe transfers in TEST mode | Transfers with an uncertain outcome stay pending, so sellers aren't paid until it runs. It never sends a transfer twice (outbox and idempotency). |
| Refund recovery (also on `main`) | `bun src/jobs/recover-refunds.ts --run` | Every **15 min** | `vb_app` | Uncertain refunds stay pending. It never refunds twice. |
| **Mail outbox worker** | `bun --no-env-file src/jobs/mail-outbox-worker.ts --run` (**#93, merged**; runbook `docs/MAIL_WORKER_RUNBOOK.md`) | `--run` **every 1 min** | **`vb_mailer`** only (`MAIL_WORKER_DATABASE_URL`): its own login and credential, with no other membership (0009 refuses otherwise). The worker refuses any other role. | Password-reset mails queue up and aren't sent (links expire after 1 hour). **0011 can't be applied** without a delivered canary reset mail (§4). |
| **Connect recovery** | **No scheduled job on `main`.** `connect-onboarding.ts` reconciles an uncertain account operation when the seller retries onboarding. A periodic sweep over `connect_account_operations` (0012) is backend task B3. | Every **15 min** once built | `vb_app` | Without the sweep, a seller whose onboarding response was lost stays "in progress" until they retry. It never creates a duplicate account. The job is behind `CONNECT_ONBOARDING_SAFETY_ENABLED`. |

Every job logs one redacted summary line per run (counts and ids only). A missing summary for 3 expected runs alerts the owner on call (§7).

**Rules for every job (DB team review, Maxwel), including the future Connect sweep (B3):**
- **Runs never overlap.** The scheduler starts a run only after the previous run of that job has ended: concurrency 1, or skip a tick while a run is still going. A run that is still going at the next tick is reported, not doubled.
- **No database transaction stays open across a provider call** (Stripe, Resend). Claims and state changes are committed before the call; the result is recorded in a new, short statement or transaction afterwards. The mail worker follows this: each 0009 function runs on its own in autocommit.

## 4. Database connection

- **Roles** (`apps/api/db/bootstrap/roles.sql`):
  - `vb_app` for the API and the jobs;
  - `vb_mailer` for the mail worker only;
  - `vb_migrator` (with `SET ROLE vb_owner`) for migrations only;
  - `vb_owner` is NOLOGIN.
  - None of them is a superuser or has `BYPASSRLS`.
  - The API service **never** holds `vb_migrator`, `vb_owner` or `postgres` credentials, and the migration credential lives only in the operator's or CI's secret store.
- **Connection:** the Supabase **Session Pooler** on port 5432 (`DATABASE_CONNECTION_MODE=session`), with TLS `verify-full` against the **Supabase root CA** (`DATABASE_SSL_CA_FILE`). Transaction pooling (6543) is refused by the code.
- **Migrations are staged.** Follow `docs/database/migrations/OPERATOR_STEPS_0008_0013.md` and, for the Supabase development project, the DB team's `docs/database/migrations/SUPABASE_DEV_ROLLOUT.md` (to be added by the DB team; it isn't on `main` yet). They are the reference and aren't copied here. In short:
  1. Apply 0001 → 0009.
  2. Operator step A, **through the operator procedure** (§2A of the operator steps): the first **Super Admin enrolled with a confirmed second factor (MFA)**, and every active staff account with one.
  3. Operator step B: a **canary password-reset mail** delivered by the `vb_mailer` worker (#93) within 24 hours. This needs a **verified sender domain**.
  4. Apply 0010 → 0013, and 0014 once it is reviewed and merged.
  5. Run the DB team's checks **H8 and H9 within 24 hours** of the apply, as defined in `SUPABASE_DEV_ROLLOUT.md`.

  The hosted executor doesn't support `--to` yet (task D2). Each hosted step needs the owner's written approval. The development ADMIN/TEMP trust policy **expires 2026-12-06**.
- **Role passwords** (`vb_app`, `vb_mailer`, `vb_migrator`) are set with psql's `\password <role>` **after `SET log_statement = 'none'`** in that session, so the password never appears in a statement log. Never `ALTER ROLE … PASSWORD '…'` as plain SQL, and never through a dashboard query that is saved or logged.
- **Pooler risk for custom roles:** the Supabase Session Pooler has to authenticate our own roles (`vb_app.<project>`, `vb_mailer.<project>`, `vb_migrator.<project>`). This is a known risk area for custom roles **(verify** with the DB team on the development project before relying on it**)**. If it fails, the fallback is a direct connection for that role, with the same TLS and CA rules.
- **0010 signs every user out once.** It ends all sessions created by the old API (`ls_rt_…`). Announce it to staff and testers. On an empty staging database it has no effect.
- **Tax rates saved in settings:** `getSettings` replaces the whole `fallbackTaxRates` map if a `settings` row exists, for example after staff save tax rates in Marketplace Admin settings. In that case, the **AK/DE/MT/NH zeros from #91 must be added to the saved table too**. On a fresh staging database there is no such row, and the defaults apply.

## 5. Secrets management

| Environment | Where secrets live | Who can read them |
| --- | --- | --- |
| Local | `apps/api/.env` and `apps/web/.env.local`, git-ignored, with development values only | The developer |
| Staging | The API host's secret store (Railway, Render or Fly secrets) and Vercel environment variables (Preview and Development scopes don't get staging secrets) | The owner plus 1 named backend maintainer |
| Production | Separate projects, services and secret stores. Different values from staging for every secret. | The owner plus 1 named maintainer; access recorded |
| Migrations | GitHub Actions environment secret `staging-db-migrate` with required reviewers, or the operator's password manager | The DB-team operator only |

- **Never** paste a secret into chat (including AI assistants), email, issues, PRs, screenshots, logs or Git. `gitleaks` runs in CI on added lines.
- If a secret is exposed, rotate it immediately, then check logs.
- **Rotation:**
  - `JWT_SECRET`: every 90 days and on any staff change. Rotating it signs everyone out.
  - Database passwords (`vb_app`, `vb_mailer`, `vb_migrator`): every 90 days, and after every migration session for `vb_migrator`.
  - Stripe restricted keys, the Resend key and S3 keys: every 90 days.
  - Webhook secrets: when the endpoint changes.
- Use **restricted** keys where the provider offers them (Stripe `rk_test_`, Resend sending-only, bucket-scoped S3) **(verify** scopes**)**.

## 6. Deploy and rollback

| Step | Trigger | Who approves |
| --- | --- | --- |
| PR → `main` | Merge after CI (`verify`, `secret-scan`, `e2e`) on the current `main`; payments and tax with 2 reviewers | Owner (merge) |
| `main` → **staging** | Automatic deploy of web (Vercel) and API (host) on push to `main`, once staging exists. The API deploy runs the health check before switching traffic. | Automatic; owner can pause |
| Database migration on staging | Manual, staged as in §4, by the DB-team operator | **Owner's written approval per hosted step** |
| Staging → **production** | Promote the same build (Vercel promotion; same API image tag) after the staging smoke test | **Owner**, plus the DB team for migrations |

**Rollback:**
- **Web:** Vercel "instant rollback" to the previous deployment **(verify)**.
- **API:** redeploy the previous image tag. Images are tagged by commit SHA. Code must stay compatible with the current schema: migrations are additive, and the API is deployed after the migration it needs.
- **Database:** only with the reviewed scripts in `docs/database/rollback/` (`00NN_*.down.sql.draft.txt`). Each refuses unless its migration is the latest applied, and runs with the DB team and the owner's approval. **Never ad-hoc SQL.** Restoring a backup is the last resort (§7).

## 7. Monitoring, backups and costs

- **Logging on `main`** is redacted: error logs name settings, codes and ids, never values or addresses (#74, #82, #83). Keep stdout logs on the host with 7–30 days retention **(verify** plan limits**)**.
- **Uptime:** an external check on `/api/health` and the home page every 1–5 minutes **(verify** free tier of the chosen tool**)**.
- **Job alerts:** see §3 (3 missed runs).
- **Later:**
  - **Sentry** for errors, with scrubbing of request bodies, cookies and addresses;
  - **PostHog** for product analytics, without personal data in events.

  Both come after staging works, and neither is needed for 30 November.
- **Backups:** Supabase's **Free** plan has **no backups** **(verify)**. Recommendations:
  - **Staging:** acceptable without backups (synthetic data, rebuildable from migrations and seed), plus a daily logical `pg_dump` of the schema for diffing.
  - **Production:** a paid Supabase plan with daily backups and, if possible, point-in-time recovery **(verify** plan and price**)**. Add a weekly encrypted `pg_dump` to separate storage, kept 30 days, and **a restore test before launch and every quarter**.
- **Cost notes, all (verify):**

  | Item | Plan |
  | --- | --- |
  | Vercel | Pro, per seat, for commercial use |
  | API host | A small container in US East, plus cron |
  | Supabase | Free for development; Pro for production, with backups |
  | Resend | Free tier for staging volume |
  | S3/R2 | R2 has no egress fees |
  | Sentry / PostHog | Free tiers first |

  Get current prices before choosing.

## 8. Owner decisions and the ordered path to staging by 30 November

**Owner decisions:**
1. The API host: **Railway, Render or Fly.io** (US East). Criteria: private networking, cron or one-off jobs, secret store, health checks, image rollback.
2. The Vercel plan for staging and production (Pro for commercial use).
3. The staging domain and sender subdomain.
4. Who holds staging and production secrets (§5).
5. Approval of each hosted database step (§4).

**What Voxlumedia must provide:**
- **Domain and DNS access** for the sender email: SPF, DKIM and DMARC records for the staging sender subdomain in Resend.
- **A Stripe account in TEST mode with Connect test mode**, so the owner can create the test bundle (`sk_test_`/`rk_test_`, webhook secret, publishable key, test account id, digest) and store it directly in the secret stores. It must never be sent by chat or email.
- **Hosting accounts** for Vercel, the API host, Resend and S3/R2, with the owner as account owner.
- **A Super Admin person** with an authenticator app, for operator step A.

**Ordered tasks.** Thursday 26 November is Thanksgiving: plan around it.

| # | When | Who | Task |
| --- | --- | --- | --- |
| 1 | Tue 24 Nov | Owner | Decide the API host, domain and Vercel plan; open accounts; start DNS verification for the sender subdomain (it can take time to propagate **(verify)**) |
| 2 | Tue 24 – Wed 25 | Backend | **Done:** **B1** bind to localhost in local mode (#94, merged; staging and production must set `API_HOST`). **B2** the mail outbox worker as `vb_mailer` (#93, merged). |
| 3 | Wed 25 | DB team | **D1:** bootstrap on the Supabase development project (`roles.sql` with `postgres` as the recorded operator, verify `extensions.sql`) with owner approval. **D2:** `--to` for the hosted executor, with tests. |
| 4 | Wed 25 | Owner | Create the Stripe TEST bundle and Connect test mode. Put the keys straight into the staging secret stores. Create the staging test-mode webhook endpoint at `/api/webhooks/stripe`. |
| 5 | Fri 27 | Backend | Deploy the API to staging (secrets per §2.1, `TRUSTED_PROXY_HOPS=0` at first). Deploy web to Vercel staging with the `API_URL` rewrite. Check `/api/health`, CORS and cookies, and that `/api/*` isn't cached. |
| 6 | Fri 27 | DB team | Apply 0001 → 0009 on staging (owner approval). |
| 7 | Sat 28 | Owner + DB team | Operator step A (Super Admin with MFA). Operator step B (canary reset mail via the B2 worker and the verified sender). |
| 8 | Sun 29 | DB team | Apply 0010 → 0013 (owner approval); verify with counts only. |
| 9 | Sun 29 | Backend | Schedule the jobs (§3): expiry, monitor (flag off until approved), transfer and refund recovery, mail worker. Verify the proxy hop count and set `TRUSTED_PROXY_HOPS`. |
| 10 | Mon 30 Nov | Owner + backend | **Staging smoke test** in Stripe TEST mode with synthetic accounts: sign-up, seller onboarding (Connect test), listing, checkout, webhook, order, transfer after delivery, refund, password reset mail. Record the evidence without secrets or addresses. |
| 11 | After 30 Nov | Backend | **B3:** Connect recovery sweep. Sentry. Renew the ADMIN/TEMP policy before **2026-12-06** if hosted steps continue. |

**Risks to the date:**
- DNS verification of the sender domain gates the canary mail (step 7) and therefore 0010–0013.
- The mail worker (#93) hasn't run against a real database yet (runbook: disposable cluster first, then staging with approval).
- Each hosted step needs the owner's approval on the day.

The API on `main` expects the functions from 0008–0013 (for example `staff_mfa_confirm_v2` in 0013). So staging isn't fully usable until 0013 is applied. If the sender domain isn't verified by Saturday, move the smoke test (step 10) to the day after 0013 lands. Steps 1–6 can still finish on time.
