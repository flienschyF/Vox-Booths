# Staging deployment: web on Netlify, API on Railway

A click-by-click checklist for one **staging** environment. Nothing here deploys automatically, and no secret, project ref or host is committed: every environment-specific value is typed into the Railway or Netlify dashboard.

Companion to `docs/HOSTING_STAGING_PLAN.md`, which this follows for the safety settings. That document was written for Vercel; the rules are the same, only the host changes.

**Shape of the deployment**

```
browser ──▶ https://<site>.netlify.app            (Next.js: pages, /api/* and /uploads/* rewrites)
                   │
                   └── rewrite (same origin to the browser) ──▶ https://<service>.up.railway.app
                                                                 (Bun API, Supabase dev database)
```

The browser never calls Railway directly. `apps/web/next.config.mjs` already rewrites `/api/:path*` and `/uploads/:path*` to `API_URL`, so the refresh-token cookie stays first-party and `COOKIE_SAMESITE=Lax` is enough. This is why `API_URL` is a Netlify environment variable rather than a hard-coded host in `netlify.toml`.

---

## Before you start

One decision is required, because the API reads its database CA from a **file path** and Railway only gives you environment variables. See [§4](#4-the-supabase-ca-on-railway-choose-one) and pick an option before step 1.4. Nothing else blocks you.

---

## 1. Railway: the API

1. **New project.** Railway → *New Project* → *Deploy from GitHub repo* → pick `flienschyF/VoxBazaar` → the `main` branch.
2. **Let it detect `railway.json`.** The committed file sets:
   - builder `DOCKERFILE`, `dockerfilePath: apps/api/Dockerfile`. Railway builds with the **repository root** as the build context, which is required: the image copies `packages/shared` as well as `apps/api`.
   - health check `/api/health`, 60 s timeout, restart on failure.
   - no start command, so the image's own `CMD ["bun", "src/index.ts"]` is used.
3. **Settings → check, do not change:** Root Directory stays **empty** (the repo root is the build context). Builder shows *Dockerfile*.
4. **Variables.** Add every row in [§3](#3-railway-variables-what-you-must-provide). Use *Raw Editor* to paste them in one go, then fill in the secrets.
5. **Volume for uploaded photos.** Railway → the service → *Volumes* → *New Volume*, mount path exactly:

   ```
   /app/apps/api/uploads
   ```

   This path is not configurable: `apps/api/src/lib/services.ts` derives it from the module location, which inside the image is `/app/apps/api/`. Without the volume, every restart or redeploy deletes the listing photos sellers uploaded, and the listings then show broken images. 1 GB is plenty for staging.
6. **Generate a domain.** *Settings → Networking → Generate Domain*. Copy the `https://…up.railway.app` URL; you need it for `PUBLIC_API_URL`'s sibling values and for Netlify's `API_URL`.
7. **Deploy** and watch the log until the health check passes. The API refuses to start, with a message naming the setting, if anything in [§3](#3-railway-variables-what-you-must-provide) is unsafe — that is by design, so read the message rather than loosening a value.

## 2. Netlify: the web app

1. **Import.** Netlify → *Add new site* → *Import an existing project* → GitHub → `flienschyF/VoxBazaar`.
2. **Build settings.** The committed `netlify.toml` already sets base `apps/web`, command `pnpm build`, publish `.next`, Node 22 and the Next.js plugin. Leave the UI fields as they are; `netlify.toml` wins.
   - pnpm workspace linking needs no `PNPM_FLAGS`: the repo root `.npmrc` already sets `node-linker=hoisted`. Do not also add `--shamefully-hoist`.
3. **Environment variables** → *Site configuration → Environment variables*:

   | Variable | Value |
   | --- | --- |
   | `API_URL` | the Railway URL from step 1.6, no trailing slash |

   That is the only one the web build needs. No `NEXT_PUBLIC_*` secret exists, and none may be added: anything with that prefix is shipped to the browser.
4. **Deploy**, then copy the site URL (`https://<site>.netlify.app`).
5. **Go back to Railway** and set the two variables that need the Netlify origin — `CORS_ORIGINS` and `PUBLIC_API_URL`, plus `WEB_URL` — then redeploy the API. This ordering is unavoidable: each side needs the other's URL.

---

## 3. Railway variables: what you must provide

Enter these in the Railway dashboard. Secrets are typed by you and never committed.

| Variable | Value | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Anything other than `development`/`test` makes the API enforce the deployed-environment rules |
| `API_HOST` | `0.0.0.0` | Required outside local mode; the API refuses to start without it. Safe here because only Railway's edge reaches the container |
| `PORT` | leave to Railway | Railway injects it and the API honours it (`PORT || 4000`). The Dockerfile's `ENV PORT=4000` is only the fallback |
| `DATABASE_URL` | **secret** — `postgres://vb_app.<ref>:<url-encoded-password>@<region>.pooler.supabase.com:5432/postgres` | Session pooler, port **5432**. Port 6543 is refused. The password must be 16+ characters and percent-encoded |
| `DATABASE_CONNECTION_MODE` | `session` | |
| `DATABASE_SCHEMA` | `voxbazaar` | `public` is refused for a hosted database |
| `DATABASE_SSL_MODE` | `verify-full` | |
| `DATABASE_SSL_CA_FILE` | absolute path from [§4](#4-the-supabase-ca-on-railway-choose-one) | Required for any Supabase host |
| `MIGRATION_DATABASE_URL` | **leave unset** | The API must never hold the migration login |
| `MAIL_WORKER_DATABASE_URL` | **leave unset** | Same, for the mail worker login |
| `JWT_SECRET` | **secret** — 32+ random characters | Generate with `bun -e "console.log(crypto.randomUUID()+crypto.randomUUID())"`. Different from every other environment. A placeholder or a value containing `change-me` is refused |
| `PUBLIC_API_URL` | the **Netlify** origin, e.g. `https://<site>.netlify.app` | Deliberate: uploaded photo URLs are built from this (`${PUBLIC_API_URL}/uploads/<name>`), so they stay same-origin for the browser and pass the media allowlist. Using the Railway URL here would make listing photos cross-origin |
| `WEB_URL` | the Netlify origin | Used in emails |
| `CORS_ORIGINS` | the exact Netlify origin, e.g. `https://<site>.netlify.app` | Exact origin, no path, no trailing slash, never `*`. Add the Netlify *deploy preview* origins only if you need them |
| `COOKIE_SECURE` | `true` | Required outside local; the API refuses `false` |
| `COOKIE_SAMESITE` | `Lax` | Correct because the browser calls `/api` on the Netlify origin through the rewrite. `None` would only be needed for genuinely cross-site calls |
| `TRUSTED_PROXY_HOPS` | `0` to start | Per `HOSTING_STAGING_PLAN.md` §2.2: keep `0` until you have counted the proxies that append to `X-Forwarded-For` on the browser → Netlify → Railway path. While it is `0`, per-IP limits use the connection address, which is Netlify's, so every buyer appears to share one address — raise `CHECKOUT_RATE_LIMIT_PER_IP` or rely on the per-identity limit |
| `CHECKOUT_RATE_LIMIT_PER_IP` | `1000` for staging | See the row above |
| `CHECKOUT_RATE_LIMIT_PER_IDENTITY` | leave default (`10`) | |
| `ALLOW_UNPAID_TEST_ORDERS` | `false` | Ignored outside local anyway, but set it explicitly |
| `STRIPE_SECRET_KEY` | **leave empty** | Checkout then answers 503, which is what the smoke test expects |
| `STRIPE_WEBHOOK_SECRET` | **leave empty** | |
| `PAYMENT_SAFETY_ENABLED` | `false` | |
| `CONNECT_ONBOARDING_SAFETY_ENABLED` | `false` | |
| `PAYMENT_MONITOR_ENABLED` | `false` | |
| `RESEND_API_KEY` | **leave empty** | Emails are printed to the Railway log instead of being sent |
| `MAIL_FROM` | leave default | |
| `S3_*` | **leave empty** | Local disk plus the volume from step 1.5 |
| `NODE_TLS_REJECT_UNAUTHORIZED` | **never set this** | `0` would disable certificate verification and the API refuses to start |

**Values only you can provide:** the `DATABASE_URL` (with the real project ref, region and `vb_app` password), a fresh `JWT_SECRET`, the Supabase CA, the Railway URL and the Netlify origin.

---

## 4. The Supabase CA on Railway: choose one

`apps/api/src/lib/database-client.ts` reads the CA with `readCaCertificates(path)`, which requires an **absolute file path**, rejects anything containing a private key, and requires every PEM block to be a CA certificate. There is no environment-variable path today, so one of these is needed.

### Option A — commit the public CA (no code change)

Supabase's root certificate is a **public** certificate: not a secret, not a project ref, not a host, so committing it does not breach the rule this document opens with.

1. Download it from the Supabase dashboard (*Project Settings → Database → SSL Configuration*).
2. Commit it as `apps/api/certs/supabase-root.crt`. The Dockerfile already copies `apps/api`, so it lands in the image.
3. Set `DATABASE_SSL_CA_FILE=/app/apps/api/certs/supabase-root.crt`.

Trade-off: the certificate is pinned in git and must be replaced when Supabase rotates it.

### Option B — a base64 variable plus a six-line code change (recommended)

Keeps certificates out of the repo and out of the image, and makes rotation a dashboard edit. The proposed change, **not applied in this PR**:

```ts
// apps/api/src/lib/database-client.ts
export function createDatabaseClient(config: DatabaseConfig, e: DatabaseEnvironment = process.env): SQL {
  assertConnectionSafety(config, e)
  const inline = e.DATABASE_SSL_CA_B64?.trim()
  const ca = config.tls === 'disable' ? undefined
    : inline ? validateCaText(Buffer.from(inline, 'base64').toString('utf8'))
    : config.caFile ? readCaCertificates(config.caFile)
    : undefined
  …
}
```

`readCaCertificates` already splits cleanly into "read the file" and "validate the text"; Option B reuses the validation (`validateCaText`) so an environment-provided CA is checked exactly as strictly as a file one — still rejecting private keys and non-CA certificates. `loadDatabaseConfig` would also need to accept `DATABASE_SSL_CA_B64` as satisfying the "Supabase needs a CA" rule in `assertConnectionSafety`.

Then set `DATABASE_SSL_CA_B64` in Railway to `base64 -w0 supabase-root.crt`, and leave `DATABASE_SSL_CA_FILE` unset.

### Option C — decode to a file at start (not recommended)

A wrapper start command (`sh -c 'echo "$DATABASE_SSL_CA_B64" | base64 -d > /tmp/ca.crt && exec bun src/index.ts'`) needs no API change but replaces the Dockerfile's `CMD`, puts the certificate in a world-readable `/tmp`, and hides a start-up failure behind a shell. Option B is smaller and safer.

**Say which option you want and I will implement it.** Until then the API cannot connect to Supabase from Railway.

---

## 5. Ten-minute smoke test

Run these against the **Netlify** URL. `$SITE` is `https://<site>.netlify.app`.

| # | Check | Expected |
| --- | --- | --- |
| 1 | `curl -i $SITE/api/health` | `200`, body `{"data":{"ok":true}…}`, and a `Cache-Control: no-store` header |
| 2 | `curl -s -o /dev/null -w '%{http_code}\n' https://<service>.up.railway.app/api/health` | `200`. If this works but #1 does not, `API_URL` on Netlify is wrong |
| 3 | Register a buyer in the UI (*Sign up*) | Lands signed in; no console error. A `vb_refresh` cookie is set on the **Netlify** domain, `HttpOnly` and `Secure` |
| 4 | Sign out, sign in again | Works. Reload the page: still signed in (the refresh cookie survives) |
| 5 | Sign in as the Super Admin (H7 account) with the authenticator code | Marketplace Admin opens. Without the code, `401 STAFF_MFA_REQUIRED` |
| 6 | Browse *Shop All*, open a shop, open a listing | Pages render; prices shown as dollars |
| 7 | Listing photos | Load over `$SITE/uploads/…`, **not** a Railway URL. Upload a new photo in My Shop Dashboard, then redeploy the API and reload: the photo is still there (this is what the volume in step 1.5 buys) |
| 8 | Add to bag, then try to check out | Refused with `503` and a clear message, because Stripe is intentionally unconfigured. No order is created |
| 9 | `curl -sI $SITE/api/categories \| grep -i cache-control` | `no-store`. A cached `/api` response would leak one visitor's data to another |
| 10 | `curl -s -X POST $SITE/api/auth/login -H 'content-type: application/json' -d '{"email":"x@example.com","password":"wrong"}'` | `401` with `{"error":{"code":"INVALID_CREDENTIALS"…}}`, never a stack trace or a database message |
| 11 | Railway logs during all of the above | No `DATABASE_URL`, password, token or CA content. Mail appears as printed output, not sent |

If #1 fails, read the Railway deploy log: the API names the setting it refused and does not start, rather than running in an unsafe state.

---

## 6. Afterwards

- **Do not point this at production data.** It targets the Supabase **development** project.
- Redeploying the web app is safe at any time. Redeploying the API restarts it; in-flight requests fail and the client retries.
- Rotate `JWT_SECRET` if it is ever pasted anywhere outside the dashboard. Every session is invalidated when you do.
- Once the hop count is verified, revisit `TRUSTED_PROXY_HOPS` and `CHECKOUT_RATE_LIMIT_PER_IP` together.
