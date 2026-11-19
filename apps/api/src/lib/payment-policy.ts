import { env } from './env'
import { assertStripeTestKey, assertStripeTestConfig } from './stripe-test-config'
import { fail } from './http'

/** Decide before any checkout side effects. Missing configuration never implies payment. */
export function checkoutPaymentMode(): 'stripe' | 'none' {
  if (env.stripeSecretKey?.trim() && env.stripeWebhookSecret?.trim()) { requirePaymentSafety(); return 'stripe' }
  // An incomplete Stripe setup must not silently downgrade to a no-charge order.
  if (env.stripeSecretKey === '' && env.stripeWebhookSecret === '' &&
      env.allowUnpaidTestOrders === true && ['development', 'test'].includes(env.nodeEnv)) return 'none'
  return fail(503, 'PAYMENTS_NOT_CONFIGURED', 'Payments are not configured.')
}

/** Activate only after the additive tables and runtime grants have been verified. */
export function requirePaymentSafety() {
  if (env.paymentSafetyEnabled !== true) fail(503, 'PAYMENT_SAFETY_DISABLED', 'Payment safety is not activated.')
  if (!env.stripeSecretKey?.trim() || !env.stripeWebhookSecret?.trim()) fail(503, 'PAYMENTS_NOT_CONFIGURED', 'Payments are not configured.')
  expectedStripeLivemode()
  // Local configuration failure is known before money/stock mutation; never create an uncertain operation for it.
  try { assertStripeTestConfig(env) } catch { fail(503, 'STRIPE_TEST_CONFIGURATION_REQUIRED', 'Stripe Test Mode configuration is not verified.') }
}
export function expectedStripeLivemode() {
  try { assertStripeTestKey(env.stripeSecretKey); return false } catch { /* This isolated rollout is test-only. */ }
  return fail(503, 'PAYMENTS_NOT_CONFIGURED', 'Stripe key environment is not recognized.')
}

export function assertFulfillablePayment(payment: any) {
  if (payment?.status !== 'paid') fail(409, 'PAYMENT_NOT_CONFIRMED', 'Payment must be confirmed before changing this order.')
  if (payment.reconciliationRequired || payment.refundReconciliationRequired) fail(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'This payment requires review.')
  if (payment.pendingRefund) fail(409, 'REFUND_IN_PROGRESS', 'A refund for this order is still being processed. Try again shortly.')
  if (payment.provider === 'stripe') { requirePaymentSafety(); return }
  if (payment.provider === 'none' && env.allowUnpaidTestOrders === true && ['development','test'].includes(env.nodeEnv)) return
  fail(409, 'PAYMENT_NOT_CONFIRMED', 'A supported confirmed payment is required.')
}
