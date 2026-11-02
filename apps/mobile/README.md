# @voxbazaar/mobile (Expo)

One app for every role. After sign-in the tabs adapt:

| Role | Tabs |
| --- | --- |
| Buyer / guest | Home · Shop · Bag · Account (orders, messages, open a shop) |
| Seller | + **My Shop**: overview, orders (ship with tracking, pickup, deliver, cancel), products (add/edit with camera photos, price, stock, publish) |
| Staff | + **Admin**: overview, seller approvals, open reports, orders (menus follow Super Admin / Support / Moderator permissions) |

Booth design, shipping profile, payouts, INFORM verification, refunds, categories, finance and settings open the web dashboard in an in-app browser.

## Run

```bash
cp .env.example .env          # use your computer's LAN IP, not localhost
npx expo install --fix        # aligns native package versions with your Expo SDK
pnpm dev                      # scan the QR code with Expo Go (Android/iOS)
```

## Build an APK

```bash
npm i -g eas-cli && eas login
eas build -p android --profile preview      # set EXPO_PUBLIC_API_URL in eas.json first
```
The result is an installable `.apk` link to share with testers. Play Store releases use `--profile production` (AAB) and Google Play's closed-testing requirement for new developer accounts.

## Payments

With `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` set (and Stripe keys on the API), checkout opens Stripe's PaymentSheet (card, Google Pay, Apple Pay). Without keys, orders are recorded without charging (staging only).

## Not in this build yet

Push notifications (needs an Expo project ID plus Firebase credentials for Android) and in-app review replies for sellers (available on web).
