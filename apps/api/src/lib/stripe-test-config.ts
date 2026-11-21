import { createHash, timingSafeEqual } from 'node:crypto'

// API v1 REST contract reviewed against Stripe's published 2026-10-28.endive reference.
export const STRIPE_API_VERSION = '2026-10-28.endive'
export interface StripeTestConfig {
  stripeSecretKey?: string; stripeWebhookSecret?: string; stripeTestPublishableKey?: string
  stripeTestAccountId?: string; stripeTestCredentialDigest?: string
}
export class StripeTestConfigurationError extends Error {
  constructor() { super('Stripe Test Mode configuration is not verified.'); this.name = 'StripeTestConfigurationError' }
}
export function assertStripeTestKey(secret: string | undefined) {
  if (typeof secret !== 'string' || secret !== secret.trim() || !/^(sk|rk)_test_[A-Za-z0-9_]+$/.test(secret)) throw new StripeTestConfigurationError()
}
/** Owner-pinned local bundle integrity, NOT proof of account ownership or permission to activate. Never log inputs. */
export function stripeTestCredentialDigest(c: StripeTestConfig) {
  return createHash('sha256').update(JSON.stringify({ version: 1, apiVersion: STRIPE_API_VERSION,
    accountId: c.stripeTestAccountId, secretKey: c.stripeSecretKey,
    publishableKey: c.stripeTestPublishableKey, webhookSecret: c.stripeWebhookSecret })).digest('hex')
}
export function assertStripeTestConfig(c: StripeTestConfig) {
  assertStripeTestKey(c.stripeSecretKey)
  if (![c.stripeWebhookSecret,c.stripeTestPublishableKey,c.stripeTestAccountId,c.stripeTestCredentialDigest].every(v => typeof v === 'string' && v === v.trim())) throw new StripeTestConfigurationError()
  if (!/^pk_test_[A-Za-z0-9_]+$/.test(c.stripeTestPublishableKey || '') ||
      !/^whsec_[A-Za-z0-9_]+$/.test(c.stripeWebhookSecret || '') ||
      !/^acct_[A-Za-z0-9]+$/.test(c.stripeTestAccountId || '') ||
      !/^[a-f0-9]{64}$/.test(c.stripeTestCredentialDigest || '')) throw new StripeTestConfigurationError()
  if (!timingSafeEqual(Buffer.from(c.stripeTestCredentialDigest!, 'hex'), Buffer.from(stripeTestCredentialDigest(c), 'hex')))
    throw new StripeTestConfigurationError()
}

