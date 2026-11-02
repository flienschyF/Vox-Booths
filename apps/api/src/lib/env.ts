const e = process.env
const list = (v?: string) => (v || '').split(',').map((s) => s.trim()).filter(Boolean)

export const env = {
  port: Number(e.PORT || 4000),
  nodeEnv: e.NODE_ENV || 'development',
  databaseUrl: e.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/voxbazaar',
  publicUrl: (e.PUBLIC_API_URL || `http://localhost:${e.PORT || 4000}`).replace(/\/$/, ''),
  webUrl: (e.WEB_URL || 'http://localhost:3000').replace(/\/$/, ''),
  corsOrigins: list(e.CORS_ORIGINS || 'http://localhost:3000,http://localhost:8081'),
  jwtSecret: e.JWT_SECRET || 'dev-only-change-me-dev-only-change-me',
  accessTtlSec: 15 * 60,
  refreshTtlSec: 30 * 24 * 3600,
  cookieSecure: (e.COOKIE_SECURE ?? (e.NODE_ENV === 'production' ? 'true' : 'false')) === 'true',
  cookieSameSite: e.COOKIE_SAMESITE || (e.NODE_ENV === 'production' ? 'None' : 'Lax'),
  stripeSecretKey: e.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: e.STRIPE_WEBHOOK_SECRET || '',
  paymentSafetyEnabled: e.PAYMENT_SAFETY_ENABLED === 'true',
  allowUnpaidTestOrders: ['development', 'test'].includes(e.NODE_ENV || 'development') && e.ALLOW_UNPAID_TEST_ORDERS === 'true',
  resendApiKey: e.RESEND_API_KEY || '',
  mailFrom: e.MAIL_FROM || 'VoxBazaar <orders@voxbazaar.com>',
  s3: { bucket: e.S3_BUCKET || '', endpoint: e.S3_ENDPOINT || '', accessKeyId: e.S3_ACCESS_KEY_ID || '', secretAccessKey: e.S3_SECRET_ACCESS_KEY || '', publicBaseUrl: (e.S3_PUBLIC_BASE_URL || '').replace(/\/$/, '') },
}

if (env.nodeEnv === 'production') {
  if (env.jwtSecret.startsWith('dev-only')) throw new Error('JWT_SECRET must be set in production')
  if (!env.stripeSecretKey.trim() || !env.stripeWebhookSecret.trim()) console.warn('[warn] Stripe credentials are incomplete: checkout is disabled.')
}
