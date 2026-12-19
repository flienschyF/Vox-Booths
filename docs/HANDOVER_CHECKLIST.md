# VoxBooths handover checklist

For the new owner of VoxBooths. Every outside service runs on **your own accounts**: you create each account, put the new
keys on the servers, check that everything works, and only then is the previous owner's access removed. No code change is
needed. Keys only go into Railway (API) or Netlify (web) settings: never into the repository, chat or email.

Out of scope here: the database (Supabase), which the DB team hands over separately.

Tick each box as you go.

## 0. Before you start

- [ ] Agree a handover day. Ideally do it **before going live**, while there are no real sellers or orders yet (see the Stripe warning in step 3).
- [ ] Have a password manager ready for the new accounts and keys.
- [ ] Get an authenticator app on your phone (Google Authenticator, Authy, 1Password, …). Staff accounts need it.

## 1. Code and hosting

- [ ] **GitHub**: the repository is transferred to your organization (Settings › General › Transfer ownership), or you are made an admin of it.
- [ ] **Railway** (API server): the project is transferred to your team, or you are added as an admin.
- [ ] **Netlify** (website): the site is transferred to your team, or you are added as an owner.
- [ ] **Domain** (`voxbooths.com`): moved to your registrar account. Note where DNS is managed: several services below ask you to add DNS records.

## 2. Super Admin in Marketplace Admin

Done in the app, no keys involved.

- [ ] The current Super Admin opens **Marketplace Admin › Users** and chooses **Add staff**: your work email, role **Super Admin**.
- [ ] The app shows a one-time **enrollment token**. It is handed to you **in person or over a call**, never by email.
- [ ] You sign in at `/login`, set up your authenticator with the token, and can open Marketplace Admin.
- [ ] You add the rest of your team (Support, Moderator, …) the same way.
- [ ] You change the previous owner's staff role to **Remove staff access** (Marketplace Admin › Users).

## 3. Stripe (payments, seller payouts, Premium Booth plan)

> **Warning:** sellers connect their payouts to one Stripe account. If the Stripe account changes after sellers have
> connected, **every seller must connect again** (My Shop Dashboard › Payouts) and money already in the old account stays there.
> Switch Stripe before going live if at all possible.

- [ ] Create a Stripe account in the company's name; turn on **Connect** (Express accounts, platform liability). Guide: `docs/STRIPE_SETUP.md`.
- [ ] Create the **Premium Booth** price ($19.99/month) and note its `price_…` id.
- [ ] Add a webhook endpoint `https://<api-domain>/api/webhooks/stripe` with the events listed in `docs/STRIPE_SETUP.md` (including the five `charge.dispute.*` events).
- [ ] Railway: replace `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PREMIUM_PRICE_ID`.
- [ ] Netlify: replace `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (the `pk_…` key; it is public by design) and redeploy.
- [ ] Apple Pay / Google Pay: register the web domain on the new account (`apps/api/scripts/register-wallet-domain.ts`, see `docs/STRIPE_SETUP.md`).
- [ ] If Stripe Tax is used (`STRIPE_TAX_ENABLED=true`): set up tax registrations in the new account.
- [ ] Check **Marketplace Admin › Stripe**: every line green.

## 4. Email (Resend)

- [ ] Create a Resend account; add and verify the sending domain (`voxbazaar.com`, DNS records at your DNS provider).
- [ ] Create an API key. Railway: replace `RESEND_API_KEY`; set `MAIL_FROM` if the sender address changes.
- [ ] Test: create a new buyer account and check that the welcome email arrives.

## 5. Shipping (Shippo)

- [ ] Create a Shippo account and connect carriers.
- [ ] Add the tracking webhook to the API (see `docs/SHIPPO_RUNBOOK.md`, step 3).
- [ ] Railway: replace `SHIPPO_API_TOKEN`, `SHIPPO_WEBHOOK_TOKEN`. Set `SHIPPO_LIVE_APPROVED=true` only when you are ready for real labels.

## 6. Sign-in security check (Cloudflare Turnstile)

- [ ] In your Cloudflare account create a Turnstile widget for the web domains. Guide: `docs/CAPTCHA_SETUP.md`.
- [ ] Railway: set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (both, or neither).

## 7. Other services (only those in use)

- [ ] **Live booths (LiveKit)**: Railway `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
- [ ] **Photo storage (Cloudflare R2 / S3)**: Railway `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL`. Copy the existing files to the new bucket first, or old photos disappear.
- [ ] **Error alerts**: Railway `ALERT_WEBHOOK_URL` → a chat channel of your team.
- [ ] **Push notifications**: Railway `VAPID_SUBJECT` → `mailto:` your support address. **Keep** `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` as they are: new keys cancel every existing subscription.

## 8. Security reset

- [ ] Railway: set a new random `JWT_SECRET` (at least 32 characters, e.g. `openssl rand -base64 48`). Everyone has to sign in again: expected.
- [ ] Check `CORS_ORIGINS`, `WEB_URL`, `PUBLIC_API_URL` and `TRUSTED_PROXY_HOPS` match your domains and hosting.
- [ ] Redeploy the API and the website.

## 9. Check that everything works

- [ ] Sign in as Super Admin (with authenticator code).
- [ ] Create a buyer account (welcome email arrives; security check shows if turned on).
- [ ] As a test seller: open a shop, connect payouts on Stripe (test mode), add a product.
- [ ] As a buyer: buy it with a Stripe test card; the seller sees the order.
- [ ] Ship it (label or tracking number); after delivery the transfer to the seller appears in Stripe.
- [ ] Issue a small refund from Marketplace Admin › Orders.
- [ ] Marketplace Admin › Stripe is all green; no errors in the alert channel.

## 10. Remove the previous owner's access

Only after step 9 passes.

- [ ] Previous owner deletes their old API keys in Stripe, Resend, Shippo, Cloudflare, LiveKit and storage.
- [ ] Previous owner is removed from GitHub, Railway, Netlify and the domain registrar.
- [ ] Previous owner's staff access is removed (step 2, last box).
- [ ] Any old keys that were ever shared by chat or email are treated as leaked: confirm they were deleted.
