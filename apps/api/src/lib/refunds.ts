import { VENDOR_ORDER_FLOW, formatCents } from '@voxbazaar/shared'
import { fail, notFound } from './http'
import { uid } from './db'
import { stripe } from './services'
import { assertFulfillablePayment, expectedStripeLivemode, requirePaymentSafety } from './payment-policy'
import { paymentStore, type PaymentStore, type PaymentTransaction } from './payment-store'

// A Stripe refund is reserved, sent and recorded in three steps, so no provider request runs inside a database
// transaction and the shop order only changes once the money has moved:
//   1. Under the order and shop-order locks: validate, then store one pending refund per order in the payment JSON.
//   2. With no transaction open: send it to Stripe with that refund's own idempotency key.
//   3. Under the locks again: record the refund and apply its status change. A seller cancellation becomes
//      `cancelled` and restores stock here, exactly once.
// An uncertain outcome keeps the pending refund and flags the order (refundReconciliationRequired), which blocks
// fulfilment, transfers and further refunds. recover() settles it by looking the refund up at Stripe; it never sends
// it again. Test-mode orders (no card charge) finish in step 1, in one transaction.

export type RefundKind = 'admin' | 'seller_cancel'
export interface RefundRequest { orderId: string; vendorOrderId: string; kind: RefundKind; reason: string; actor: string; amountCents?: number; shopId?: string }
export interface RefundResult { outcome: 'refunded' | 'already_cancelled'; vendorOrder: any; amountCents: number; buyerEmail?: string }
interface PendingRefund { key: string; vendorOrderId: string; amountCents: number; kind: RefundKind; reason: string; actor: string; at: string }

const LEASE_MS = 120_000
const cancellable = (status: string) => (VENDOR_ORDER_FLOW[status] || []).includes('cancelled')
// Only ever called while this order's pending refund is being settled, so the flag can only be that refund's.
const settled = ({ pendingRefund, refundReconciliationRequired, ...payment }: any) => payment
const safeCode = (e: any) => /^[A-Z0-9_]{1,64}$/.test(e?.safeCode || '') ? e.safeCode : 'PROVIDER_OUTCOME_UNCERTAIN'
const uncertain = (): never => fail(502, 'REFUND_REQUIRES_RECONCILIATION', 'The refund outcome must be reconciled before another attempt.')

export function createRefundService(store: PaymentStore = paymentStore, request: typeof stripe = stripe, now = () => Date.now()) {
  const iso = () => new Date(now()).toISOString()
  const confirmed = (r: any, p: PendingRefund) => typeof r?.id === 'string' && r.id.startsWith('re_') && r.status === 'succeeded' &&
    r.amount === p.amountCents && r.metadata?.refund_key === p.key

  async function apply(tx: PaymentTransaction, order: any, vo: any, p: PendingRefund, providerRef: string): Promise<RefundResult> {
    await tx.insertRefund({ id: uid('rfd'), order_id: order.id, vendor_order_id: vo.id, amount_cents: p.amountCents, reason: p.reason, actor: p.actor, provider_ref: providerRef })
    const at = iso()
    let status = vo.status, history = [...(vo.history || [])]
    if (p.kind === 'seller_cancel') {
      if (cancellable(vo.status)) {
        await tx.restoreStock(vo.items)
        status = 'cancelled'; history.push({ status, at })
        await tx.audit(p.actor, `Order ${vo.id} -> cancelled`)
      } else await tx.audit('system', `Refund on ${vo.id} recorded, but the order was no longer cancellable; review required`)
    } else {
      const left = vo.subtotal_cents + vo.shipping_cents + vo.tax_cents - await tx.refundTotal(vo.id)
      if (left <= 0) status = 'refunded'
      history.push({ status: left <= 0 ? 'refunded' : 'partially_refunded', at })
    }
    await tx.setVendorStatus(vo.id, status, history)
    await tx.audit(p.actor, `Refund ${formatCents(p.amountCents)} on ${vo.id}: ${p.reason}`)
    return { outcome: 'refunded', vendorOrder: { ...vo, status, history }, amountCents: p.amountCents, buyerEmail: order.email }
  }

  function reserve(req: RefundRequest) {
    return store.transaction(async (tx): Promise<{ done: RefundResult } | { pending: PendingRefund; intentId: string }> => {
      const order = await tx.lockOrder(req.orderId), vo = await tx.lockVendorOrder(req.vendorOrderId)
      if (!order || !vo || vo.order_id !== order.id || (req.shopId && vo.shop_id !== req.shopId)) notFound('Order')
      assertFulfillablePayment(order.payment) // paid, supported provider, no reconciliation flag, no refund in progress
      if (req.kind === 'seller_cancel') {
        if (vo.status === 'cancelled') return { done: { outcome: 'already_cancelled', vendorOrder: vo, amountCents: 0 } }
        if (!cancellable(vo.status)) fail(409, 'INVALID_TRANSITION', `This order can’t be changed from ${vo.status} to cancelled.`)
      }
      const stripePaid = order.payment.provider === 'stripe'
      if (stripePaid && await tx.operation(vo.id)) fail(409, 'REFUND_REQUIRES_RECONCILIATION', 'Reconcile the seller transfer before refunding this order.')
      const remaining = vo.subtotal_cents + vo.shipping_cents + vo.tax_cents - await tx.refundTotal(vo.id)
      const amountCents = req.kind === 'seller_cancel' ? remaining : req.amountCents!
      if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > remaining) fail(409, 'REFUND_CONFLICT', 'The refundable amount changed.')
      const p: PendingRefund = { key: stripePaid ? `vb-refund-${expectedStripeLivemode() ? 'live' : 'test'}-${crypto.randomUUID()}` : '',
        vendorOrderId: vo.id, amountCents, kind: req.kind, reason: req.reason, actor: req.actor, at: iso() }
      if (!stripePaid) return { done: await apply(tx, order, vo, p, '') }
      await tx.payment(order.id, { ...order.payment, pendingRefund: p })
      return { pending: p, intentId: order.payment.intentId }
    })
  }

  /** Runs `fn` only while `p` is still this order's pending refund; another worker may have settled it already. */
  function whilePending<T>(orderId: string, p: PendingRefund, fn: (tx: PaymentTransaction, order: any) => Promise<T>) {
    return store.transaction(async tx => {
      const order = await tx.lockOrder(orderId)
      return order?.payment?.pendingRefund?.key === p.key ? fn(tx, order) : null
    })
  }
  const finalize = (orderId: string, p: PendingRefund, providerRef: string) => whilePending(orderId, p, async (tx, order) => {
    const result = await apply(tx, order, await tx.lockVendorOrder(p.vendorOrderId), p, providerRef)
    await tx.payment(order.id, settled(order.payment))
    return result
  })
  const hold = (orderId: string, p: PendingRefund, code: string) => whilePending(orderId, p, async (tx, order) => {
    if (order.payment.refundReconciliationRequired) return
    await tx.payment(order.id, { ...order.payment, refundReconciliationRequired: true })
    await tx.audit('system', `Refund ${p.vendorOrderId}: provider reconciliation required (${code})`)
  })
  const release = (orderId: string, p: PendingRefund, code: string) => whilePending(orderId, p, async (tx, order) => {
    await tx.payment(order.id, settled(order.payment))
    await tx.audit('system', `Refund ${p.vendorOrderId} was not made (${code}); the order is unchanged`)
  })

  async function refund(req: RefundRequest): Promise<RefundResult> {
    const reserved = await reserve(req)
    if ('done' in reserved) return reserved.done
    const { pending: p, intentId } = reserved
    let result: any
    try {
      result = await request('/refunds', { payment_intent: intentId, amount: p.amountCents,
        metadata: { order_id: req.orderId, vendor_order_id: p.vendorOrderId, refund_key: p.key } }, 'POST', { idempotencyKey: p.key })
    } catch (e: any) {
      // A definitive rejection moved no money: release the reservation and report the provider error.
      if (e?.uncertain === false) { await release(req.orderId, p, safeCode(e)); throw e }
      await hold(req.orderId, p, safeCode(e)); return uncertain()
    }
    if (!confirmed(result, p)) { await hold(req.orderId, p, 'REFUND_NOT_CONFIRMED'); return uncertain() }
    return await finalize(req.orderId, p, result.id) ??
      await store.transaction(async tx => ({ outcome: 'refunded' as const, vendorOrder: await tx.lockVendorOrder(p.vendorOrderId), amountCents: p.amountCents }))
  }

  /** Settles one order's pending refund from Stripe's own record. Never sends a refund request. */
  async function reconcile(orderId: string) {
    requirePaymentSafety() // Reject local configuration before a recovery catch can create a review hold.
    const payment = await store.transaction(async tx => (await tx.lockOrder(orderId))?.payment)
    const p: PendingRefund | undefined = payment?.pendingRefund
    if (!p) return { orderId, action: 'none' }
    if (!payment.refundReconciliationRequired && now() - Date.parse(p.at) < LEASE_MS) return { orderId, action: 'in_progress' }
    let list: any
    try { list = await request('/refunds', { payment_intent: payment.intentId, limit: 100 }, 'GET') } catch (e: any) {
      await hold(orderId, p, safeCode(e)); return { orderId, action: 'needs_reconciliation' }
    }
    const matches = Array.isArray(list?.data) ? list.data.filter((r: any) => r?.metadata?.refund_key === p.key) : null
    if (matches?.length === 1 && confirmed(matches[0], p)) {
      await finalize(orderId, p, matches[0].id); return { orderId, action: 'refunded' }
    }
    if (matches?.length === 1 && ['failed', 'canceled'].includes(matches[0].status) && matches[0].amount === p.amountCents) {
      await release(orderId, p, 'PROVIDER_REFUND_' + String(matches[0].status).toUpperCase()); return { orderId, action: 'released' }
    }
    // No record, several records, a still-pending refund or an incomplete listing: keep it for manual review.
    await hold(orderId, p, list?.has_more ? 'RECONCILIATION_INCOMPLETE' : 'REFUND_NOT_FOUND')
    return { orderId, action: 'needs_reconciliation' }
  }

  async function recover(limit = 25) {
    requirePaymentSafety()
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Recovery limit must be between 1 and 100')
    const results: { orderId: string; action: string }[] = []
    for (const id of await store.pendingRefundOrders(limit)) {
      try { results.push(await reconcile(id)) } catch { results.push({ orderId: id, action: 'needs_reconciliation' }) }
    }
    return results
  }
  return { refund, reconcile, recover }
}

const service = createRefundService()
export const refundVendorOrderService = service.refund
export const recoverPendingRefunds = service.recover
