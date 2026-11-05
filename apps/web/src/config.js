// Runtime configuration (see apps/web/.env.example).
// By default the browser calls the API through this site's own /api/* path (Next.js rewrite),
// so the refresh cookie is first-party. Set NEXT_PUBLIC_API_URL only to call the API directly.
export const config = {
  apiUrl: (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, ''),
  stripePublishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || '',
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || 'https://voxbazaar.com').replace(/\/+$/, ''),
  // Demo account passwords are for local development only: production builds ignore the flag.
  showDevAccounts: process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_SHOW_DEV_ACCOUNTS === 'true',
}
