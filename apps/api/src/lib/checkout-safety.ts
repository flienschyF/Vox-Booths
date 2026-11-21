import { createHash } from 'node:crypto'
import { checkoutState } from '@voxbazaar/shared'
import { invalid, fail, notFound } from './http'
import { env } from './env'
import { stripe } from './services'
import { paymentProfile, paymentIntentKey, paymentIntentParams, cardIntentMatches, LEGACY_PAYMENT_PROFILE } from './stripe-payment-profile'
export { paymentIntentKey, paymentIntentParams } from './stripe-payment-profile'
import { expectedStripeLivemode, requirePaymentSafety } from './payment-policy'
import { paymentStore, type PaymentStore, type PaymentTransaction } from './payment-store'

// Checkout reserves stock when the order is created, before the buyer pays. This module makes sure that reservation
// always ends: the PaymentIntent is linked under the order lock, a definitively rejected PaymentIntent releases the
// stock at once, and an unpaid reservation is cancelled at Stripe and released after its expiry. Everything lives in
// the existing `orders.payment` JSON (no schema change); internal keys are removed from every client DTO.

export const DEFAULT_RESERVATION_MINUTES = 60
export const reservationMinutes = () => env.checkoutReservationMinutes ?? DEFAULT_RESERVATION_MINUTES
/** Keys of `orders.payment` that are server-only and never returned to clients. */
export const INTERNAL_PAYMENT_KEYS = ['pendingRefund', 'checkoutKeyHash', 'checkoutFingerprint', 'reservationExpiresAt', 'releaseReason',
  'paymentRequestProfile', 'expiryNextAttemptAtMs', 'expiryLastAttemptAtMs', 'expiryAttemptCount', 'expiryClaimToken', 'paymentMonitor'] as const

// Conservatively anchor to order creation, before the first provider POST. Never extend this window on retry.
export const PAYMENT_RECOVERY_WINDOW_MS = 23 * 60 * 60_000
export const withinPaymentRecoveryWindow = (createdAt: string | Date, now: number) => {
  const age = now - new Date(createdAt).getTime()
  return Number.isFinite(age) && age >= -60_000 && age < PAYMENT_RECOVERY_WINDOW_MS
}
const requireResumable = (p: any) => {
  const state = checkoutState(p)
  if (state === 'review') fail(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'This payment requires review. Do not start another checkout.')
  if (state === 'expired') fail(409, 'CHECKOUT_EXPIRED', 'This checkout has ended and its inventory reservation was released.')
  return state
}
const EXPIRY_LEASE_MS = 120_000
const retryDelay = (attempt: number) => [60_000, 120_000, 300_000, 900_000][Math.min(Math.max(attempt - 1, 0), 3)]

const expiryCancelKey = (orderId: string, intentId: string) => `vb-order-${orderId}-expire-${intentId}-v1`

// ---------------- Checkout idempotency (optional Idempotency-Key request header) ----------------
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')
const canonical = (v: any): any => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v
const text = (v: unknown) => String(v ?? '').trim()

/** Returns the validated key, or null when the header is absent. A random UUID (36 characters) is the expected form. */
export function checkoutIdempotencyKey(header: string | null): string | null {
  if (header === null) return null
  const key = header.trim()
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(key)) invalid([{ field: 'Idempotency-Key', message: 'Use 32 to 128 letters, digits, hyphens or underscores' }])
  return key
}
/** Keys are scoped to the signed-in buyer, or to the email of a guest checkout. Only the hash is stored. */
export const checkoutKeyHash = (user: { id: string } | null, email: string, key: string) =>
  sha256(`vb-checkout-v1\n${user ? 'user:' + user.id : 'guest:' + email}\n${key}`)
/** Identifies the request content, so a reused key with a different bag or address is rejected. */
export function checkoutFingerprint(body: any, email: string) {
  const { items = [], contact = {}, address = {}, delivery = {} } = body || {}
  return sha256(JSON.stringify(canonical({
    email,
    items: Array.isArray(items) ? items.map((i: any) => ({ productId: text(i?.productId), variant: i?.variant ?? null,
      personalization: text(i?.personalization) || null, quantity: Number(i?.quantity) || 1 })) : [],
    contact: { fullName: text(contact?.fullName), phone: text(contact?.phone) },
    address: { line1: text(address?.line1), line2: text(address?.line2), city: text(address?.city), state: text(address?.state), zip: text(address?.zip) },
    delivery: delivery && typeof delivery === 'object' && !Array.isArray(delivery) ? delivery : {},
  })))
}
/** Transaction-scoped advisory lock id for one key hash (60 bits, always a valid bigint). */
export const advisoryLockId = (keyHash: string) => BigInt('0x' + keyHash.slice(0, 15)).toString()

// ---------------- Reservation release (shared with the payment_intent.canceled webhook) ----------------
/**
 * Ends one unpaid reservation under the order lock: restores stock and cancels the open shop orders exactly once.
 * A shop order already past an open state is never reopened or restocked; the payment is flagged for review instead.
 */
export async function releaseReservation(tx: PaymentTransaction, order: any, at: string, actor: string,
  messages: { released: string; unsafe: string }, extra: Record<string, unknown> = {}): Promise<'released' | 'reconciliation_required'> {
  const payment = order.payment
  const vos = await tx.vendorOrders(order.id)
  if (vos.some(v => !['awaiting_shipment', 'preparing_pickup', 'cancelled'].includes(v.status))) {
    await tx.payment(order.id, { ...payment, status: 'failed', reconciliationRequired: true, ...extra })
    await tx.audit(actor, messages.unsafe)
    return 'reconciliation_required'
  }
  const active = vos.filter(v => v.status !== 'cancelled')
  await tx.restoreStock(active.flatMap(v => v.items))
  for (const vo of active) await tx.cancelVendorOrder(vo.id, [...vo.history, { status: 'cancelled', at }])
  await tx.payment(order.id, { ...payment, status: 'failed', stockReleasedAt: at, ...extra })
  await tx.audit(actor, messages.released)
  return 'released'
}

const safeCode = (e: any) => /^[A-Z0-9_]{1,64}$/.test(e?.safeCode || '') ? e.safeCode : 'PROVIDER_OUTCOME_UNCERTAIN'
const OPEN_INTENT = ['requires_payment_method', 'requires_confirmation', 'requires_action']
const SETTLING_INTENT = ['succeeded', 'processing', 'requires_capture']

export type ExpiryAction = 'none' | 'released' | 'payment_in_progress' | 'needs_reconciliation' | 'retry'

export function createReservationService(store: PaymentStore = paymentStore, request: typeof stripe = stripe, now = () => Date.now()) {
  const iso = () => new Date(now()).toISOString()
  const expiresAt = (order: any) => order.payment?.reservationExpiresAt
    ? Date.parse(order.payment.reservationExpiresAt) : Date.parse(order.created_at) + reservationMinutes() * 60_000
  const expirable = (order: any) => {
    const p = order?.payment
    return !!p && p.provider === 'stripe' && p.status === 'requires_payment' && !p.stockReleasedAt && !p.reconciliationRequired && expiresAt(order) <= now()
  }
  const intentMatches = (pi: any, order: any, id?: string) => typeof pi?.id === 'string' && pi.id.startsWith('pi_') && (!id || pi.id === id) &&
    pi.metadata?.order_id === order.id && pi.amount === order.total_cents && pi.currency === 'usd' && pi.livemode === expectedStripeLivemode() && cardIntentMatches(pi, order)

  /** Links the checkout's PaymentIntent under the order lock. A different intent that is already linked is never replaced. */
  function linkIntent(orderId: string, intentId: string) {
    return store.transaction(async tx => {
      const order = await tx.lockOrder(orderId)
      if (!order) return { result: 'missing' as const, payment: null }
      const p = order.payment || {}
      if (p.intentId === intentId) return { result: 'already_linked' as const, payment: p }
      if (p.intentId) {
        await tx.audit('system', `Order ${orderId}: a second payment intent was not linked; review required`)
        return { result: 'conflict' as const, payment: p }
      }
      const payment = { ...p, intentId }
      await tx.payment(orderId, payment)
      return { result: 'linked' as const, payment }
    })
  }

  /** Stripe definitively rejected the PaymentIntent request, so no intent exists: release the reservation now. */
  function setupRejected(orderId: string, code: string) {
    return store.transaction(async tx => {
      const order = await tx.lockOrder(orderId), p = order?.payment
      if (!order || p?.provider !== 'stripe' || p.status !== 'requires_payment' || p.intentId || p.stockReleasedAt || p.reconciliationRequired) return 'none' as const
      return releaseReservation(tx, order, iso(), 'system', {
        released: `Order ${orderId}: payment setup was rejected (${code}); inventory released`,
        unsafe: `Order ${orderId}: payment setup was rejected (${code}); fulfillment reconciliation required`,
      }, { releaseReason: 'payment_setup_rejected' })
    })
  }

  const flag = (orderId: string, code: string) => store.transaction(async tx => {
    const order = await tx.lockOrder(orderId)
    if (!order || order.payment?.reconciliationRequired) return
    await tx.payment(orderId, { ...order.payment, reconciliationRequired: true })
    await tx.audit('system', `Order ${orderId}: checkout expiry stopped for review (${code})`)
  })

  /** Read/resume one existing order. Never creates an order, and never recreates an old unlinked attempt. */
  async function checkout(orderId: string) {
    requirePaymentSafety()
    let snapshot = await store.transaction(tx => tx.lockOrder(orderId))
    if (!snapshot) return notFound('Order')
    if (requireResumable(snapshot.payment) === 'paid') return { mode: snapshot.payment.provider === 'stripe' ? 'stripe' : 'none' }
    let pi: any
    if (!snapshot.payment.intentId) {
      if (!withinPaymentRecoveryWindow(snapshot.created_at, now())) {
        snapshot = await store.transaction(async tx => {
          const fresh = await tx.lockOrder(orderId)
          if (fresh && !fresh.payment.intentId && checkoutState(fresh.payment) === 'active') {
            fresh.payment = { ...fresh.payment, reconciliationRequired: true }
            await tx.payment(orderId, fresh.payment)
            await tx.audit('system', `Order ${orderId}: unlinked payment recovery window ended; reconciliation required`)
          }
          return fresh
        })
        if (!snapshot) return notFound('Order')
        if (requireResumable(snapshot.payment) === 'paid') return { mode: 'stripe' }
      }
      if (!snapshot.payment.intentId) {
        // Recheck immediately before the POST: time spent awaiting a lock cannot extend the window.
        if (!withinPaymentRecoveryWindow(snapshot.created_at, now())) {
          await flag(orderId, 'PAYMENT_RECOVERY_WINDOW_ENDED')
          return fail(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'This payment requires review.')
        }
        try { pi = await request('/payment_intents', paymentIntentParams(snapshot), 'POST', { idempotencyKey: paymentIntentKey(orderId, paymentProfile(snapshot)), ...(paymentProfile(snapshot) === LEGACY_PAYMENT_PROFILE ? { legacyPaymentIntent: true as const } : {}) }) }
        catch (error: any) {
          if (error?.uncertain === false) {
            try { await setupRejected(orderId, safeCode(error)) } catch { /* durable reservation remains eligible for recovery */ }
          }
          throw error
        }
        if (!intentMatches(pi, snapshot)) { await flag(orderId, 'PAYMENT_INTENT_MISMATCH'); return fail(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'This payment requires review.') }
        const linked = await linkIntent(orderId, pi.id)
        if (!['linked', 'already_linked'].includes(linked.result)) {
          await flag(orderId, 'PAYMENT_LINK_CONFLICT')
          return fail(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'This payment requires review.')
        }
        requireResumable(linked.payment)
        snapshot.payment = linked.payment
      }
    }
    if (!pi) pi = await request(`/payment_intents/${snapshot.payment.intentId}`, {}, 'GET')
    if (!intentMatches(pi, snapshot, snapshot.payment.intentId)) { await flag(orderId, 'PAYMENT_INTENT_MISMATCH'); return fail(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'This payment requires review.') }
    // Recheck after provider I/O: a webhook may have paid/released/flagged this order meanwhile.
    const state = await store.transaction(async tx => {
      const fresh = await tx.lockOrder(orderId)
      if (!fresh) return notFound('Order')
      if (fresh.payment.intentId !== pi.id) return 'review'
      const current = requireResumable(fresh.payment)
      if (current === 'paid') return 'paid'
      if (pi.status === 'canceled') {
        await releaseReservation(tx, fresh, iso(), 'system', {
          released: `Order ${orderId}: canceled payment confirmed on checkout resume; inventory released`,
          unsafe: `Order ${orderId}: canceled payment requires fulfillment reconciliation`,
        }, { releaseReason: 'provider_canceled' })
        return checkoutState((await tx.lockOrder(orderId)).payment)
      }
      return current
    })
    if (state === 'review') { await flag(orderId, 'PAYMENT_LINK_CONFLICT'); return fail(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'This payment requires review.') }
    if (state === 'expired') return fail(409, 'CHECKOUT_EXPIRED', 'This checkout has ended and its inventory reservation was released.')
    if (state === 'paid') return { mode: 'stripe' }
    if (SETTLING_INTENT.includes(pi.status)) return { mode: 'stripe', status: 'processing' }
    if (!OPEN_INTENT.includes(pi.status) || typeof pi.client_secret !== 'string' || !pi.client_secret)
      return fail(502, 'PAYMENT_PROVIDER_ERROR', 'The payment provider request could not be confirmed.')
    return { mode: 'stripe', clientSecret: pi.client_secret }
  }

  async function expireOne(orderId: string): Promise<ExpiryAction> {
    const snapshot = await store.transaction(tx => tx.lockOrder(orderId))
    if (!expirable(snapshot)) return 'none'
    let intentId: string | undefined = snapshot.payment.intentId
    if (!intentId) {
      if (!withinPaymentRecoveryWindow(snapshot.created_at, now())) {
        // Do not replay creation once the provider might have forgotten the original key.
        const flagged = await store.transaction(async tx => {
          const fresh = await tx.lockOrder(orderId)
          if (!expirable(fresh) || fresh.payment.intentId) return false
          await tx.payment(orderId, { ...fresh.payment, reconciliationRequired: true })
          await tx.audit('system', `Order ${orderId}: unlinked payment recovery window ended; reconciliation required`)
          return true
        })
        return flagged ? 'needs_reconciliation' : 'none'
      }
      // Checkout may have created the intent without linking it (timeout or crash). Replaying the same idempotent
      // request returns that intent, or creates one that is cancelled below; it never leaves a second payable intent.
      let created: any
      try { created = await request('/payment_intents', paymentIntentParams(snapshot), 'POST', { idempotencyKey: paymentIntentKey(orderId, paymentProfile(snapshot)), ...(paymentProfile(snapshot) === LEGACY_PAYMENT_PROFILE ? { legacyPaymentIntent: true as const } : {}) }) } catch (e: any) {
        if (e?.uncertain === false) return (await setupRejected(orderId, safeCode(e))) === 'released' ? 'released' : 'needs_reconciliation'
        return 'retry'
      }
      if (!intentMatches(created, snapshot)) { await flag(orderId, 'PAYMENT_INTENT_MISMATCH'); return 'needs_reconciliation' }
      if (!['linked', 'already_linked'].includes((await linkIntent(orderId, created.id)).result)) return 'retry'
      intentId = created.id as string
    }
    let pi = await request(`/payment_intents/${intentId}`, {}, 'GET')
    if (!intentMatches(pi, snapshot, intentId)) { await flag(orderId, 'PAYMENT_INTENT_MISMATCH'); return 'needs_reconciliation' }
    // A payment that succeeded or is still processing is settled by its signed webhook, never released here.
    if (SETTLING_INTENT.includes(pi.status)) return 'payment_in_progress'
    if (pi.status !== 'canceled') {
      if (!OPEN_INTENT.includes(pi.status)) return 'retry'
      try {
        pi = await request(`/payment_intents/${intentId}/cancel`, { cancellation_reason: 'abandoned' }, 'POST', { idempotencyKey: expiryCancelKey(orderId, intentId) })
      } catch { return 'retry' } // e.g. the buyer paid at the last moment: the next run reads the intent again
      if (!intentMatches(pi, snapshot, intentId) || pi.status !== 'canceled') return 'retry'
    }
    // Stripe confirms the intent can no longer be paid. Release under the lock, unless a webhook got there first.
    return store.transaction(async tx => {
      const order = await tx.lockOrder(orderId)
      if (!expirable(order) || order.payment.intentId !== intentId) return 'none' as const
      const r = await releaseReservation(tx, order, iso(), 'system', {
        released: `Order ${orderId}: checkout reservation expired; inventory released`,
        unsafe: `Order ${orderId}: checkout expiry requires fulfillment reconciliation`,
      }, { releaseReason: 'reservation_expired' })
      return r === 'released' ? 'released' as const : 'needs_reconciliation' as const
    })
  }

  /** Cancels and releases unpaid reservations past their expiry. Safe to run repeatedly and concurrently. */
  async function expire(limit = 25) {
    requirePaymentSafety()
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Expiry limit must be between 1 and 100')
    const results: { orderId: string; action: ExpiryAction }[] = []
    for (const id of await store.expiredReservations(limit, reservationMinutes(), new Date(now()).toISOString())) {
      // Persist ownership and scheduling BEFORE provider I/O. A crash cannot keep the oldest row at the head forever.
      const claim = await store.transaction(async tx => {
        const order = await tx.lockOrder(id), p = order?.payment
        if (!p || p.provider !== 'stripe' || checkoutState(p) !== 'active' ||
            (Number.isFinite(p.expiryNextAttemptAtMs) && p.expiryNextAttemptAtMs > now())) return null
        const expiry = expiresAt(order)
        if (!Number.isFinite(expiry)) {
          await tx.payment(id, { ...p, reconciliationRequired: true })
          await tx.audit('system', `Order ${id}: invalid reservation timestamp; reconciliation required`)
          return { invalid: true as const }
        }
        if (expiry > now()) {
          await tx.payment(id, { ...p, expiryLastAttemptAtMs: now(), expiryNextAttemptAtMs: expiry })
          return null
        }
        const token = crypto.randomUUID(), attempt = Math.min((Number.isSafeInteger(p.expiryAttemptCount) ? Math.max(0, p.expiryAttemptCount) : 0) + 1, 1000)
        await tx.payment(id, { ...p, expiryClaimToken: token, expiryLastAttemptAtMs: now(), expiryAttemptCount: attempt, expiryNextAttemptAtMs: now() + EXPIRY_LEASE_MS })
        return { token, attempt, invalid: false as const }
      })
      if (!claim) continue
      if (claim.invalid) { results.push({ orderId: id, action: 'needs_reconciliation' }); continue }
      let action: ExpiryAction
      try { action = await expireOne(id) } catch { action = 'retry' }
      await store.transaction(async tx => {
        const order = await tx.lockOrder(id), p = order?.payment
        if (!p || p.expiryClaimToken !== claim.token) return // a newer worker owns the retry schedule
        const { expiryClaimToken: _claim, ...rest } = p
        await tx.payment(id, { ...rest, expiryNextAttemptAtMs: now() + (action === 'payment_in_progress' ? 900_000 : retryDelay(claim.attempt)) })
      })
      results.push({ orderId: id, action })
    }
    return results
  }
  return { linkIntent, setupRejected, expire, checkout }
}

const service = createReservationService()
export const linkCheckoutIntent = service.linkIntent
export const releaseRejectedCheckout = service.setupRejected
export const expireCheckoutReservations = service.expire
export const resumeCheckoutPayment = service.checkout
