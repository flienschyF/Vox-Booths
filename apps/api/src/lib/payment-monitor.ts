import type { PaymentTransaction } from './payment-store'
export type MonitorTransaction = Pick<PaymentTransaction, 'lockOrder' | 'vendorOrders' | 'payment' | 'audit'> & { databaseTime?: () => Promise<number> }

export interface MonitorPolicy { warnMinutes: number; reconcileMinutes: number; recheckMinutes: number }
export interface MonitorClaim { id: string; token: string }
export interface MonitorQueue { unresolved: number; warningAge: number; reconciliationAge: number; reviewRequired: number; invalidLocalState: number; oldestUnresolvedAgeMs: number }
export interface PaymentMonitorStore {
  databaseTime?: () => Promise<number>
  claim(limit: number, at: number, leaseMs: number): Promise<MonitorClaim[]>
  transaction<T>(work: (tx: MonitorTransaction) => Promise<T>): Promise<T>
  queue(at: number, policy: MonitorPolicy): Promise<MonitorQueue>
}
export const MONITOR_LEASE_MS = 120_000
// Maximum current expiry backoff is 15 minutes, lease is 2 minutes; allow scheduler/retry slack.
export const EXPIRY_RETRY_ALLOWANCE_MS = 30 * 60_000
export function monitorEscalationAt(order: any, policy: MonitorPolicy) {
  const created = new Date(order.created_at).getTime()
  const raw = order.payment?.reservationExpiresAt
  const expiration = typeof raw === 'string' && raw.trim() ? Date.parse(raw) : NaN
  const retry = order.payment?.expiryNextAttemptAtMs
  const validRetry = retry == null || (Number.isSafeInteger(retry) && retry >= 0)
  return Number.isFinite(created) && Number.isFinite(expiration) && expiration >= created && validRetry
    ? Math.max(created + policy.reconcileMinutes * 60_000, expiration + EXPIRY_RETRY_ALLOWANCE_MS,
      retry == null ? 0 : retry + MONITOR_LEASE_MS) : NaN
}
export function validateMonitorPolicy(p: MonitorPolicy) {
  if (![p.warnMinutes, p.reconcileMinutes, p.recheckMinutes].every(n => Number.isInteger(n) && n >= 1 && n <= 43200) ||
      p.warnMinutes >= p.reconcileMinutes || p.reconcileMinutes < EXPIRY_RETRY_ALLOWANCE_MS / 60_000 || p.recheckMinutes > 1440) throw new Error('Invalid payment monitoring thresholds')
  return Object.freeze({ ...p })
}
const eligible = (p: any) => p?.provider === 'stripe' && p.status === 'requires_payment' &&
  !p.stockReleasedAt && !p.reconciliationRequired && !p.refundReconciliationRequired
const cents = (n: any) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647

/** No provider dependency: elapsed time proves only that an outcome is unresolved, never that it failed. */
export function createPaymentMonitor(store: PaymentMonitorStore, input: MonitorPolicy, now?: () => number) {
  const policy = validateMonitorPolicy(input)
  const wall = now ?? (() => Date.now())
  // Explicit clock injection is for isolated tests. Production SQL store supplies database time.
  const time = () => now ? Promise.resolve(now()) : store.databaseTime ? store.databaseTime() : Promise.resolve(wall())
  async function inspect(claim: MonitorClaim, runId: string) {
    return store.transaction(async tx => {
      const order = await tx.lockOrder(claim.id), p = order?.payment
      const at = !now && tx.databaseTime ? await tx.databaseTime() : await time()
      if (!eligible(p) || p.paymentMonitor?.claimToken !== claim.token || p.paymentMonitor.nextCheckAtMs <= at) return 'skipped' as const
      // Same parent -> vendor lock order as webhook, refund and expiry writers. No provider I/O occurs here.
      const vendors = await tx.vendorOrders(order.id)
      const created = new Date(order.created_at).getTime(), age = at - created, escalationAt = monitorEscalationAt(order, policy)
      const valid = Number.isFinite(created) && Number.isFinite(escalationAt) && age >= -60_000 && cents(order.total_cents) && order.total_cents > 0 &&
        [order.items_cents, order.shipping_cents, order.tax_cents].every(cents) &&
        order.total_cents === order.items_cents + order.shipping_cents + order.tax_cents &&
        (p.intentId == null || (typeof p.intentId === 'string' && /^pi_[A-Za-z0-9_]{1,252}$/.test(p.intentId))) &&
        vendors.length > 0 && vendors.every(v => v.order_id === order.id && ['awaiting_shipment', 'preparing_pickup'].includes(v.status) &&
          [v.subtotal_cents, v.shipping_cents, v.tax_cents].every(cents)) &&
        vendors.reduce((sum, v) => sum + v.subtotal_cents, 0) === order.items_cents &&
        vendors.reduce((sum, v) => sum + v.shipping_cents, 0) === order.shipping_cents &&
        vendors.reduce((sum, v) => sum + v.tax_cents, 0) === order.tax_cents
      const { claimToken: _claim, ...previous } = p.paymentMonitor
      const monitor = { ...previous, runId, lastCheckedAtMs: at, nextCheckAtMs: at + policy.recheckMinutes * 60_000, reason: 'PAYMENT_OUTCOME_UNRESOLVED' }
      if (!valid) {
        // Malformed/inconsistent data is an operator alert, not permission to change financial state.
        await tx.payment(order.id, { ...p, paymentMonitor: { ...monitor, reason: 'INVALID_LOCAL_STATE' } })
        return 'invalid' as const
      }
      if (at >= escalationAt) {
        await tx.payment(order.id, { ...p, reconciliationRequired: true,
          paymentMonitor: { ...monitor, escalatedAtMs: at, reason: 'PAYMENT_OUTCOME_UNRESOLVED' } })
        await tx.audit('system', `Payment monitor ${runId}: Order ${order.id}: unresolved outcome escalated; reservation preserved`)
        return 'reconciliation' as const
      }
      const warning = age >= policy.warnMinutes * 60_000
      // Keep the immutable creation-time anchor. Repeated or reordered events cannot extend these thresholds.
      monitor.nextCheckAtMs = Math.max(at + 1000, Math.min(monitor.nextCheckAtMs,
        warning ? escalationAt : created + policy.warnMinutes * 60_000))
      if (warning && !Number.isSafeInteger(previous.warnedAtMs)) {
        await tx.payment(order.id, { ...p, paymentMonitor: { ...monitor, warnedAtMs: at, reason: 'PAYMENT_OUTCOME_UNRESOLVED' } })
        await tx.audit('system', `Payment monitor ${runId}: Order ${order.id}: unresolved outcome warning; reservation preserved`)
        return 'warning' as const
      }
      await tx.payment(order.id, { ...p, paymentMonitor: monitor })
      return 'pending' as const
    })
  }
  return {
    async run(limit = 25, budgetMs = 20_000, runId: string = crypto.randomUUID()) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(budgetMs) || budgetMs < 100 || budgetMs > 60_000)
        throw new Error('Invalid payment monitor batch bounds')
      if (!/^[a-f0-9-]{36}$/.test(runId)) throw new Error('Invalid monitoring run identifier')
      const started = wall(), claims = await store.claim(limit, await time(), MONITOR_LEASE_MS)
      const counts = { selected: claims.length, checked: 0, pending: 0, warning: 0, reconciliation: 0, invalid: 0, skipped: 0, errors: 0 }
      let budgetExhausted = false
      for (const claim of claims) {
        if (wall() - started >= budgetMs) { budgetExhausted = true; break } // unprocessed durable claims recover after their lease
        try { counts[await inspect(claim, runId)]++; counts.checked++ }
        catch { counts.errors++ } // claim remains leased; no raw DB error or speculative financial write
      }
      return { counts, queue: await store.queue(await time(), policy), budgetExhausted, policy }
    },
  }
}

/** Strict summary allowlist: no order/intent IDs, access keys, bodies, provider payloads or raw errors. */
export async function runPaymentMonitorBatch(run: (runId: string) => Promise<Awaited<ReturnType<ReturnType<typeof createPaymentMonitor>['run']>>>, now = () => Date.now()) {
  const runId = crypto.randomUUID(), startedAt = new Date(now()).toISOString()
  try {
    const result = await run(runId), c = result.counts, q = result.queue
    const degraded = result.budgetExhausted || c.warning > 0 || c.reconciliation > 0 || c.invalid > 0 || c.errors > 0 || q.warningAge > 0 || q.reviewRequired > 0 || q.reconciliationAge > 0 || q.invalidLocalState > 0
    return { exitCode: degraded ? 2 : 0, report: {
      event: 'payment_monitor_batch', version: 1, runId, startedAt, finishedAt: new Date(now()).toISOString(),
      status: degraded ? 'degraded' : 'completed', budgetExhausted: !!result.budgetExhausted,
      thresholdsMinutes: { warning: result.policy.warnMinutes, reconciliation: result.policy.reconcileMinutes, recheck: result.policy.recheckMinutes },
      counts: { selected: c.selected, checked: c.checked, pending: c.pending, warning: c.warning, reconciliation: c.reconciliation, invalid: c.invalid, skipped: c.skipped, errors: c.errors },
      queue: { unresolved: q.unresolved, warningAge: q.warningAge, reconciliationAge: q.reconciliationAge, reviewRequired: q.reviewRequired, invalidLocalState: q.invalidLocalState, oldestUnresolvedAgeMs: q.oldestUnresolvedAgeMs },
    } }
  } catch {
    return { exitCode: 1, report: { event: 'payment_monitor_batch', version: 1, runId, startedAt, finishedAt: new Date(now()).toISOString(), status: 'failed', category: 'PAYMENT_MONITOR_RUN_FAILED' } }
  }
}
