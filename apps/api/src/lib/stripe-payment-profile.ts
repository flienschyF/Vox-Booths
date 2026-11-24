import { fail } from './http'
export const CARD_PAYMENT_PROFILE = 'card-v2' as const
export const LEGACY_PAYMENT_PROFILE = 'legacy-v1' as const
export type PaymentProfile = typeof CARD_PAYMENT_PROFILE | typeof LEGACY_PAYMENT_PROFILE
export interface IntentOrder { id: string; email: string; total_cents: number; payment?: { paymentRequestProfile?: unknown } }
export function paymentProfile(order: IntentOrder): PaymentProfile {
  const p = order.payment?.paymentRequestProfile
  if (p === undefined) return LEGACY_PAYMENT_PROFILE // Never reinterpret an already-started unversioned attempt.
  if (p === CARD_PAYMENT_PROFILE) return CARD_PAYMENT_PROFILE
  return fail(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'This payment request requires review.')
}
export const paymentIntentKey = (orderId: string, profile: PaymentProfile = LEGACY_PAYMENT_PROFILE) =>
  profile === LEGACY_PAYMENT_PROFILE ? 'vb-order-'+orderId+'-payment-v1' : 'vb-order-'+orderId+'-payment-v2-card'
/** Exact original body retained for existing/unlinked v1 replay. Do not modernize it in place. */
export const legacyIntentParams = (order: IntentOrder) => ({ amount: order.total_cents, currency: 'usd', receipt_email: order.email,
  transfer_group: order.id, automatic_payment_methods: { enabled: true }, metadata: { order_id: order.id } })
export const paymentIntentParams = (order: IntentOrder) => paymentProfile(order) === LEGACY_PAYMENT_PROFILE ? legacyIntentParams(order) :
  { amount: order.total_cents, currency: 'usd', receipt_email: order.email, transfer_group: order.id,
    allowed_payment_method_types: ['card'], metadata: { order_id: order.id } }
const canonical = (v: any): any => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v
/** The only permitted unpinned request is an exact, explicitly identified original v1 creation replay. */
export function validIntentCreation(params: any, key: string | undefined, legacy: boolean) {
  const id = params?.metadata?.order_id
  if (typeof id !== 'string' || !id || typeof params.receipt_email !== 'string' || !Number.isSafeInteger(params.amount) || params.amount <= 0) return false
  const order = { id, email: params.receipt_email, total_cents: params.amount,
    ...(legacy ? {} : { payment: { paymentRequestProfile: CARD_PAYMENT_PROFILE } }) }
  return key === paymentIntentKey(id, legacy ? LEGACY_PAYMENT_PROFILE : CARD_PAYMENT_PROFILE) &&
    JSON.stringify(canonical(params)) === JSON.stringify(canonical(paymentIntentParams(order)))
}
export function cardIntentMatches(pi: any, order: IntentOrder) {
  return paymentProfile(order) === LEGACY_PAYMENT_PROFILE ||
    (Array.isArray(pi?.payment_method_types) && pi.payment_method_types.length === 1 && pi.payment_method_types[0] === 'card')
}

