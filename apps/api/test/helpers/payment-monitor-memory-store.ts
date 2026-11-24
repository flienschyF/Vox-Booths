import { MemoryPaymentStore } from './payment-memory-store'
import { monitorEscalationAt, type MonitorPolicy, type PaymentMonitorStore } from '../../src/lib/payment-monitor'

export class MemoryPaymentMonitorStore extends MemoryPaymentStore implements PaymentMonitorStore {
  async claim(limit: number, at: number, leaseMs: number) {
    return this.transaction(async tx => {
      const token = crypto.randomUUID(), numeric = (v: any) => Number.isSafeInteger(v) && v >= 0 ? v : 0
      const due = (v: any) => numeric(v) > at+86400_000 ? 0 : numeric(v)
      const orders = [...this.data.orders.values()].filter(o => o.payment?.provider === 'stripe' && o.payment.status === 'requires_payment' &&
        !o.payment.stockReleasedAt && !o.payment.reconciliationRequired && !o.payment.refundReconciliationRequired && due(o.payment.paymentMonitor?.nextCheckAtMs) <= at)
        .sort((a,b) => (numeric(a.payment.paymentMonitor?.lastCheckedAtMs) || new Date(a.created_at).getTime()) -
          (numeric(b.payment.paymentMonitor?.lastCheckedAtMs) || new Date(b.created_at).getTime()) || a.id.localeCompare(b.id)).slice(0, limit)
      for (const order of orders) {
        const previous = order.payment.paymentMonitor
        await tx.payment(order.id, { ...order.payment, paymentMonitor: {
          ...(previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : {}),
          claimToken: token, lastCheckedAtMs: at, nextCheckAtMs: at + leaseMs,
        } })
      }
      return orders.map(o => ({ id: o.id, token }))
    })
  }
  async queue(at: number, policy: MonitorPolicy) {
    const stripe = [...this.data.orders.values()].filter(o => o.payment?.provider === 'stripe')
    const unresolved = stripe.filter(o => o.payment.status === 'requires_payment' && !o.payment.stockReleasedAt)
    const ages = unresolved.map(o => Math.max(0, at - new Date(o.created_at).getTime())).filter(Number.isFinite)
    return { unresolved: unresolved.length, warningAge: ages.filter(age => age >= policy.warnMinutes*60_000).length,
      reconciliationAge: unresolved.filter(o => monitorEscalationAt(o,policy) <= at).length,
      reviewRequired: unresolved.filter(o => o.payment.reconciliationRequired || o.payment.refundReconciliationRequired).length,
      invalidLocalState: unresolved.filter(o => o.payment.paymentMonitor?.reason === 'INVALID_LOCAL_STATE').length,
      oldestUnresolvedAgeMs: Math.max(0, ...ages) }
  }
}
