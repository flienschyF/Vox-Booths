import { describe, expect, test } from 'bun:test'
import { runExpiryBatch } from '../src/lib/checkout-expiry-report'
describe('offline expiry operator reporting', () => {
  test('empty and successful batches have a structured healthy summary', async () => {
    const r = await runExpiryBatch(async limit => { expect(limit).toBe(5); return [{ orderId: 'order-1', action: 'released' }] })
    expect(r.exitCode).toBe(0); expect(r.report).toMatchObject({ status: 'completed', processed: 1, counts: { released: 1, retry: 0 } })
    expect((await runExpiryBatch(async () => [])).exitCode).toBe(0)
  })
  test.each(['retry', 'needs_reconciliation', 'unrecognized'])('%s cannot produce a healthy exit', async action => {
    const r = await runExpiryBatch(async () => [{ orderId: 'order-1', action }])
    expect(r.exitCode).toBe(2); expect(r.report.status).toBe('degraded')
  })
  test('failures have a safe category without raw connection/provider messages', async () => {
    const r = await runExpiryBatch(async () => { throw new Error('sensitive-provider-or-database-details') })
    expect(r.exitCode).toBe(1); expect(r.report).toMatchObject({ status: 'failed', category: 'EXPIRY_RUN_FAILED' })
    expect(JSON.stringify(r)).not.toContain('sensitive-provider')
  })
  test.each([0, 101, 1.5])('invalid limit %p fails before invoking work', async limit => {
    let called = false
    await expect(runExpiryBatch(async () => { called = true; return [] }, limit)).rejects.toThrow('Limit')
    expect(called).toBe(false)
  })
})
