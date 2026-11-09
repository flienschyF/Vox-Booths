import { describe, expect, test } from 'bun:test'
import { loadEnv } from '../src/lib/env'
import { createRateLimiter } from '../src/lib/rate-limit'
import { advisoryLockId, checkoutFingerprint, checkoutKeyHash } from '../src/lib/checkout-safety'
import { loadPaymentMonitorConfig } from '../src/lib/payment-monitor-config'

// Pure checks: no database, network or module mocks. `bun test` runs with NODE_ENV=test.
describe('checkout configuration', () => {
  test('monitoring defaults disabled and validates threshold order without enabling Stripe', () => {
    const e = loadPaymentMonitorConfig({})
    expect([e.enabled,e.warnMinutes,e.reconcileMinutes,e.recheckMinutes]).toEqual([false,60,180,15])
    expect(loadEnv({NODE_ENV:'test'}).stripeSecretKey).toBe('')
    const enabled = loadPaymentMonitorConfig({PAYMENT_MONITOR_ENABLED:'true',PAYMENT_MONITOR_WARN_MINUTES:'30',PAYMENT_MONITOR_RECONCILE_MINUTES:'90',PAYMENT_MONITOR_RECHECK_MINUTES:'5'})
    expect([enabled.enabled,enabled.warnMinutes,enabled.reconcileMinutes]).toEqual([true,30,90])
    for (const value of ['0','NaN','-1','43201']) expect(()=>loadPaymentMonitorConfig({PAYMENT_MONITOR_WARN_MINUTES:value})).toThrow()
    expect(()=>loadPaymentMonitorConfig({PAYMENT_MONITOR_RECONCILE_MINUTES:'60'})).toThrow()
    expect(()=>loadPaymentMonitorConfig({PAYMENT_MONITOR_ENABLED:'yes'})).toThrow()
    expect(()=>loadPaymentMonitorConfig({CHECKOUT_RESERVATION_MINUTES:'1380'})).toThrow()
    expect(()=>loadPaymentMonitorConfig({CHECKOUT_RESERVATION_MINUTES:'1380',PAYMENT_MONITOR_RECONCILE_MINUTES:'1410'})).not.toThrow()
    expect(()=>loadEnv({NODE_ENV:'test',PAYMENT_MONITOR_ENABLED:'bad',PAYMENT_MONITOR_WARN_MINUTES:'bad'})).not.toThrow()
  })
  test('defaults: 60-minute reservations, 30 checkouts per address and 10 per buyer every 10 minutes', () => {
    const e = loadEnv({ NODE_ENV: 'test' })
    expect([e.checkoutReservationMinutes, e.checkoutRateLimitPerIp, e.checkoutRateLimitPerIdentity]).toEqual([60, 30, 10])
  })
  test('explicit values are used, and 0 disables a rate limit', () => {
    const e = loadEnv({ NODE_ENV: 'test', CHECKOUT_RESERVATION_MINUTES: '45', CHECKOUT_RATE_LIMIT_PER_IP: '0', CHECKOUT_RATE_LIMIT_PER_IDENTITY: '5' })
    expect([e.checkoutReservationMinutes, e.checkoutRateLimitPerIp, e.checkoutRateLimitPerIdentity]).toEqual([45, 0, 5])
  })
  test.each([
    ['CHECKOUT_RESERVATION_MINUTES', '14'], ['CHECKOUT_RESERVATION_MINUTES', '1381'], ['CHECKOUT_RESERVATION_MINUTES', '30.5'],
    ['CHECKOUT_RATE_LIMIT_PER_IP', '-1'], ['CHECKOUT_RATE_LIMIT_PER_IDENTITY', 'many'],
  ])('%s=%s fails closed and names only the setting', (name, value) => {
    let message = ''
    try { loadEnv({ NODE_ENV: 'test', [name]: value }) } catch (e: any) { message = e.message }
    expect(message).toContain(name); expect(message).not.toContain(`=${value}`)
  })
})

describe('rate limiter', () => {
  test('allows max requests per window, then rejects until the window resets', () => {
    let now = 0; const limiter = createRateLimiter({ windowMs: 1000, now: () => now })
    expect([1, 2, 3, 4].map(() => limiter.hit('k', 3))).toEqual([true, true, true, false])
    now = 999; expect(limiter.hit('k', 3)).toBe(false)
    now = 1000; expect(limiter.hit('k', 3)).toBe(true)
  })
  test('keys are independent and a limit of 0 never rejects', () => {
    const limiter = createRateLimiter({ windowMs: 1000, now: () => 0 })
    expect(limiter.hit('a', 1)).toBe(true); expect(limiter.hit('a', 1)).toBe(false); expect(limiter.hit('b', 1)).toBe(true)
    expect(Array.from({ length: 50 }, () => limiter.hit('c', 0)).every(Boolean)).toBe(true)
  })
  test('memory stays bounded: expired windows are pruned first, then the oldest key', () => {
    let now = 0; const limiter = createRateLimiter({ windowMs: 10, maxKeys: 2, now: () => now })
    limiter.hit('a', 1); limiter.hit('b', 1); now = 5; limiter.hit('c', 1) // full: drops the oldest ('a')
    expect(limiter.hit('a', 1)).toBe(true) // 'a' starts fresh
    now = 100; for (const k of ['x', 'y', 'z']) expect(limiter.hit(k, 1)).toBe(true)
  })
})

describe('checkout idempotency helpers', () => {
  const body = { items: [{ productId: 'p1', quantity: 2 }], contact: { fullName: 'A B' }, address: { state: 'VA', zip: '22314' } }
  test('the key hash is scoped to the buyer or guest email and never contains the key', () => {
    const key = 'k'.repeat(40)
    const guest = checkoutKeyHash(null, 'a@example.test', key)
    expect(guest).toMatch(/^[a-f0-9]{64}$/); expect(guest).not.toContain(key)
    expect(checkoutKeyHash(null, 'b@example.test', key)).not.toBe(guest)
    expect(checkoutKeyHash({ id: 'usr_1' }, 'a@example.test', key)).not.toBe(guest)
  })
  test('the fingerprint ignores key order and whitespace but not content', () => {
    const reordered = { address: { zip: ' 22314 ', state: 'VA' }, contact: { fullName: ' A B ' }, items: [{ quantity: 2, productId: 'p1' }] }
    expect(checkoutFingerprint(reordered, 'a@example.test')).toBe(checkoutFingerprint(body, 'a@example.test'))
    expect(checkoutFingerprint({ ...body, items: [{ productId: 'p1', quantity: 3 }] }, 'a@example.test')).not.toBe(checkoutFingerprint(body, 'a@example.test'))
    expect(checkoutFingerprint(body, 'b@example.test')).not.toBe(checkoutFingerprint(body, 'a@example.test'))
  })
  test('advisory lock ids are positive bigints below 2^60', () => {
    const id = BigInt(advisoryLockId('f'.repeat(64)))
    expect(id > 0n && id < 2n ** 60n).toBe(true)
  })
})
