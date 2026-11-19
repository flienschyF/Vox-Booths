export type ExpiryResult = { orderId: string; action: string }
/** Provider/database implementations are injected; this module has no configuration or connection side effects. */
export async function runExpiryBatch(expire: (limit: number) => Promise<ExpiryResult[]>, limit = 5, now = () => Date.now()) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Limit must be 1..100')
  const runId = crypto.randomUUID(), startedAt = new Date(now()).toISOString()
  try {
    const results = await expire(limit)
    const counts = Object.fromEntries(['none', 'released', 'payment_in_progress', 'needs_reconciliation', 'retry'].map(action => [action, results.filter(r => r.action === action).length]))
    const degraded = results.some(r => ['retry', 'needs_reconciliation'].includes(r.action) || !(r.action in counts))
    return { exitCode: degraded ? 2 : 0, report: { runId, startedAt, finishedAt: new Date(now()).toISOString(), status: degraded ? 'degraded' : 'completed', processed: results.length, counts, results } }
  } catch {
    return { exitCode: 1, report: { runId, startedAt, finishedAt: new Date(now()).toISOString(), status: 'failed', category: 'EXPIRY_RUN_FAILED' } }
  }
}
