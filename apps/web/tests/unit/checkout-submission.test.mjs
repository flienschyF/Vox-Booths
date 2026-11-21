import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createCheckoutSubmission } from '../../src/lib/checkoutSubmission.ts'
import { createCheckoutStorage } from '../../src/lib/checkoutStorage.ts'
import { checkoutState } from '@voxbazaar/shared'

const body = () => ({ items: [{ productId: 'p1', quantity: 1, variant: null, personalization: null }], delivery: { s1: 'ship' }, contact: { email: 'buyer@example.test', fullName: 'Test Buyer', phone: '' }, address: { line1: '1 Test St', city: 'Test', state: 'VA', zip: '22314' } })
const scope = 'api:test/user:1/bag:1'
const response = { order: { id: 'VB-TEST', payment: { status: 'requires_payment' } }, accessKey: 'fixture-access', payment: { mode: 'stripe', clientSecret: 'fixture-secret' } }
const memoryStorage = () => {
  const entries = new Map()
  return { getItem: k => entries.get(k) || null, setItem: (k, v) => entries.set(k, v), removeItem: k => entries.delete(k), entries }
}
function fixture(create = async () => response, storage = memoryStorage(), exclusive = async fn => fn()) {
  const calls = []
  return { storage, calls, controller: createCheckoutSubmission({ storage: () => storage, exclusive,
    create: async (payload, key) => { calls.push({ payload, key }); return create(payload, key) } }) }
}

describe('checkout submission lifecycle (offline)', () => {
  test('recovery-only retries across remounts keep the original key and body without persisting PII', async () => {
    const storage = memoryStorage(), calls = []
    const create = async (payload, key, recoveryOnly) => { calls.push({payload,key,recoveryOnly}); if(calls.length === 1) throw new Error('lost response'); return response }
    const make = () => createCheckoutSubmission({create, storage:()=>storage})
    await assert.rejects(make().submit(body(),scope))
    await make().submit(body(),scope,true)
    assert.equal(calls[0].key,calls[1].key);assert.deepEqual(calls[0].payload,calls[1].payload)
    assert.equal(calls[1].recoveryOnly,true)
    assert.doesNotMatch(JSON.stringify([...storage.entries]),/buyer@example|Test Buyer|Test St|fixture-secret/)
  })
  test('rapid and concurrent submissions share one request before any React render', async () => {
    let release
    const f = fixture(() => new Promise(resolve => { release = resolve }))
    assert.equal(f.controller.getState().phase, 'idle')
    const first = f.controller.submit(body(), scope)
    assert.equal(f.controller.getState().phase, 'submitting')
    const duplicates = Array.from({ length: 20 }, () => f.controller.submit(body(), scope))
    assert.ok(duplicates.every(p => p === first))
    while (!release) await new Promise(resolve => setImmediate(resolve))
    assert.equal(f.calls.length, 1)
    release(response)
    assert.ok((await Promise.all([first, ...duplicates])).every(r => r === response))
    assert.equal(f.controller.getState().phase, 'success')
    assert.equal(await f.controller.submit(body(), scope), response)
    assert.equal(f.calls.length, 1, 'a stale success handler cannot send another order')
  })

  test('different intent during a pending request is rejected without another POST', async () => {
    let release
    const f = fixture(() => new Promise(resolve => { release = resolve }))
    const pending = f.controller.submit(body(), scope)
    const changed = body(); changed.items[0].quantity = 2
    await assert.rejects(f.controller.submit(changed, scope), /already being submitted/)
    while (!release) await new Promise(resolve => setImmediate(resolve))
    release(response); await pending
    assert.equal(f.calls.length, 1)
  })

  for (const code of ['NETWORK_ERROR', 'PAYMENT_PROVIDER_ERROR', 'RATE_LIMITED', 'VALIDATION_ERROR', 'UNAUTHENTICATED', 'PAYMENT_RECONCILIATION_REQUIRED']) {
    test(`${code}: error -> retry -> success retains the same key and body`, async () => {
      let attempt = 0
      const error = Object.assign(new Error('fixture'), { code, details: [{ field: 'email' }] })
      const f = fixture(async () => { if (++attempt === 1) throw error; return response })
      await assert.rejects(f.controller.submit(body(), scope), e => e === error)
      assert.deepEqual(f.controller.getState(), { phase: 'error', error })
      assert.equal(await f.controller.restartExpired(), false, 'uncertain outcomes never rotate a key')
      await f.controller.submit(body(), scope)
      assert.equal(f.calls[0].key, f.calls[1].key)
      assert.deepEqual(f.calls[0].payload, f.calls[1].payload)
      assert.match(f.calls[0].key, /^[a-f0-9-]{36}$/)
      assert.deepEqual(f.controller.getState(), { phase: 'success', error: null })
    })
  }

  test('reload/remount recovers the key without persisting contact or payment data', async () => {
    const f = fixture(async () => { throw new Error('lost response') })
    await assert.rejects(f.controller.submit(body(), scope))
    const remount = fixture(undefined, f.storage)
    await remount.controller.submit(body(), scope)
    assert.equal(f.calls[0].key, remount.calls[0].key)
    const persisted = JSON.stringify([...f.storage.entries])
    for (const privateValue of ['buyer@example.test', 'Test Buyer', '1 Test St', 'fixture-access', 'fixture-secret']) assert.ok(!persisted.includes(privateValue))
  })

  test('two tabs serialize key selection and send the same key to the backend', async () => {
    const storage = memoryStorage()
    let tail = Promise.resolve()
    const exclusive = fn => { const pending = tail.then(fn); tail = pending.catch(() => {}); return pending }
    const a = fixture(undefined, storage, exclusive), b = fixture(undefined, storage, exclusive)
    await Promise.all([a.controller.submit(body(), scope), b.controller.submit(body(), scope)])
    assert.equal(a.calls[0].key, b.calls[0].key, 'server can deduplicate independent tabs')
  })

  test('another tab changing its checkout cannot erase the first intent before a reload', async () => {
    const a = fixture(async () => { throw new Error('lost response') })
    await assert.rejects(a.controller.submit(body(), scope))
    const b = fixture(undefined, a.storage), changed = body(); changed.contact.phone = '5550100'
    await b.controller.submit(changed, scope)
    const reloadedA = fixture(undefined, a.storage)
    await reloadedA.controller.submit(body(), scope)
    assert.equal(reloadedA.calls[0].key, a.calls[0].key)
    assert.notEqual(b.calls[0].key, a.calls[0].key)
  })

  test('key order alone does not change the checkout intent', async () => {
    const f = fixture(async () => { throw new Error('retry') })
    await assert.rejects(f.controller.submit(body(), scope))
    const { address, contact, delivery, items } = body()
    await assert.rejects(f.controller.submit({ address, contact, delivery, items }, scope))
    assert.equal(f.calls[0].key, f.calls[1].key)
  })

  for (const [name, change] of [
    ['quantity', b => { b.items[0].quantity++ }], ['variant', b => { b.items[0].variant = 'Blue' }],
    ['personalization', b => { b.items[0].personalization = 'Initials' }], ['delivery', b => { b.delivery.s1 = 'pickup' }],
    ['email', b => { b.contact.email = 'other@example.test' }], ['name', b => { b.contact.fullName = 'Other Buyer' }],
    ['phone', b => { b.contact.phone = '5550100' }], ['address', b => { b.address.zip = '22315' }],
  ]) test(`changed ${name} generates a fresh key`, async () => {
    const f = fixture(async () => { throw new Error('retry') })
    await assert.rejects(f.controller.submit(body(), scope))
    const changed = body(); change(changed)
    await assert.rejects(f.controller.submit(changed, scope))
    assert.notEqual(f.calls[0].key, f.calls[1].key)
  })

  test('new cart lifecycle, API environment or buyer generates a fresh key for identical details', async () => {
    const f = fixture()
    for (const s of [scope, 'api:test/user:1/bag:2', 'api:test/user:2/bag:2', 'api:other/user:2/bag:2']) await f.controller.submit(body(), s)
    assert.equal(new Set(f.calls.map(c => c.key)).size, 4)
  })

  test('explicit restart after definitive expiry rotates exactly once', async () => {
    let expired = true
    const f = fixture(async () => { if (expired) throw Object.assign(new Error('expired'), { code: 'CHECKOUT_EXPIRED' }); return response })
    await assert.rejects(f.controller.submit(body(), scope))
    await assert.rejects(f.controller.submit(body(), scope))
    assert.equal(f.calls[0].key, f.calls[1].key)
    const restart = f.controller.restartExpired()
    assert.equal(f.controller.restartExpired(), restart, 'rapid restart clicks share one rotation')
    assert.equal(await restart, true)
    assert.equal(f.controller.getState().phase, 'idle')
    assert.equal(await f.controller.restartExpired(), false)
    expired = false; await f.controller.submit(body(), scope)
    assert.notEqual(f.calls[1].key, f.calls[2].key)
  })

  test('all storage blocked prevents a POST that could not be retried after refresh', async () => {
    const storage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
    const f = fixture(async () => { throw new Error('lost response') }, storage)
    await assert.rejects(f.controller.submit(body(), scope), e => e.code === 'CHECKOUT_STORAGE_UNAVAILABLE')
    await assert.rejects(f.controller.submit(body(), scope), e => e.code === 'CHECKOUT_STORAGE_UNAVAILABLE')
    assert.equal(f.calls.length, 0)
  })

  test('a malformed persisted record is replaced before submitting', async () => {
    const storage = memoryStorage(), get = storage.getItem; storage.getItem = k => get(k) || '{broken'
    const f = fixture(undefined, storage); await f.controller.submit(body(), scope)
    assert.match(f.calls[0].key, /^[a-f0-9-]{36}$/)
  })

  test('mutations after submit do not change the captured request', async () => {
    const f = fixture(), input = body(), original = body()
    const pending = f.controller.submit(input, scope)
    input.items[0].quantity = 99
    await pending; assert.deepEqual(f.calls[0].payload, original)
  })

  test('an incomplete success response retains its key for recovery', async () => {
    let attempt = 0
    const f = fixture(async () => ++attempt === 1 ? { order: { id: 'VB-TEST' } } : response)
    await assert.rejects(f.controller.submit(body(), scope), /could not be confirmed/)
    await f.controller.submit(body(), scope)
    assert.equal(f.calls[0].key, f.calls[1].key)
  })

  test('a paid replay without a client secret goes to the existing order', async () => {
    const paid = { ...response, order: { id: 'VB-TEST', payment: { status: 'paid' } }, payment: { mode: 'stripe' } }
    const f = fixture(async () => paid)
    assert.equal(await f.controller.submit(body(), scope), paid)
  })

  test('a processing replay preserves its existing order without a new payment form', async () => {
    const processing = { ...response, payment: { mode: 'stripe', status: 'processing' } }
    const f = fixture(async () => processing)
    assert.equal(await f.controller.submit(body(), scope), processing)
  })

  test('session fallback recovers the same key and bag after a fresh controller is created', async () => {
    const local = memoryStorage(), session = memoryStorage(), blocked = () => { throw new Error('local storage blocked') }
    const storage = createCheckoutStorage(() => local, () => session)
    storage.setItem('voxbazaar-bag-v2', JSON.stringify({ intentId: 'bag-one', items: body().items }))
    const f = fixture(async () => { throw new Error('lost response') }, storage)
    await assert.rejects(f.controller.submit(body(), scope))
    const remounted = fixture(undefined, createCheckoutStorage(blocked, () => session))
    await remounted.controller.submit(body(), scope)
    assert.equal(f.calls[0].key, remounted.calls[0].key)
    assert.equal(JSON.parse(storage.getItem('voxbazaar-bag-v2')).intentId, 'bag-one')
  })

  test('a session backup survives localStorage becoming unavailable after the first attempt', async () => {
    const local = memoryStorage(), session = memoryStorage()
    const f = fixture(async () => { throw new Error('lost response') }, createCheckoutStorage(() => local, () => session))
    await assert.rejects(f.controller.submit(body(), scope))
    const reloaded = fixture(undefined, createCheckoutStorage(() => { throw new Error('blocked') }, () => session))
    await reloaded.controller.submit(body(), scope)
    assert.equal(f.calls[0].key, reloaded.calls[0].key)
  })

  test('without secure cross-tab coordination a browser sends no order request', async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window'), nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {} })
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
    let calls = 0
    try {
      const controller = createCheckoutSubmission({ create: async () => { calls++; return response }, storage: () => memoryStorage() })
      await assert.rejects(controller.submit(body(), scope), e => e.code === 'CHECKOUT_BROWSER_UNSUPPORTED')
      assert.equal(calls, 0)
    } finally {
      if (previous) Object.defineProperty(globalThis, 'window', previous); else delete globalThis.window
      if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator
    }
  })

  test('restoring localStorage cannot revive an expired key over a newer session retry', async () => {
    const local = memoryStorage(), session = memoryStorage(); let blocked = false, phase = 'expired'
    const storage = () => createCheckoutStorage(() => { if (blocked) throw new Error('blocked'); return local }, () => session)
    const f = fixture(async () => { throw Object.assign(new Error('fixture'), { code: phase === 'expired' ? 'CHECKOUT_EXPIRED' : 'NETWORK_ERROR' }) }, storage())
    await assert.rejects(f.controller.submit(body(), scope))
    const oldLocal = new Map(local.entries)
    await f.controller.restartExpired(); phase = 'lost'
    blocked = true
    await assert.rejects(f.controller.submit(body(), scope))
    blocked = false
    for (const [key, value] of oldLocal) local.setItem(key, value) // simulate an older restored primary storage snapshot
    const reloaded = fixture(undefined, storage()); await reloaded.controller.submit(body(), scope)
    assert.notEqual(f.calls[0].key, f.calls[1].key)
    assert.equal(reloaded.calls[0].key, f.calls[1].key)
  })

  test('session-only storage cannot originate or rotate a key that other tabs cannot share', async () => {
    const local = memoryStorage(), session = memoryStorage(); let blocked = true
    const storage = createCheckoutStorage(() => { if (blocked) throw new Error('blocked'); return local }, () => session)
    const f = fixture(async () => { throw Object.assign(new Error('expired'), { code: 'CHECKOUT_EXPIRED' }) }, storage)
    await assert.rejects(f.controller.submit(body(), scope), e => e.code === 'CHECKOUT_STORAGE_UNAVAILABLE')
    assert.equal(f.calls.length, 0)
    blocked = false; await assert.rejects(f.controller.submit(body(), scope))
    const original = f.calls[0].key
    blocked = true
    await assert.rejects(f.controller.restartExpired(), e => e.code === 'CHECKOUT_STORAGE_UNAVAILABLE')
    await assert.rejects(f.controller.submit(body(), scope))
    assert.equal(f.calls[1].key, original, 'the only tab-local POST can reuse the previously shared key')
  })

  test('conflicting backup keys fail closed without overwriting either attempt', async () => {
    const local = memoryStorage(), session = memoryStorage(), storage = () => createCheckoutStorage(() => local, () => session)
    const f = fixture(async () => { throw new Error('lost') }, storage())
    await assert.rejects(f.controller.submit(body(), scope))
    const [key, value] = [...session.entries][0], conflicting = { ...JSON.parse(value), key: crypto.randomUUID() }
    session.setItem(key, JSON.stringify(conflicting))
    const reloaded = fixture(undefined, storage())
    await assert.rejects(reloaded.controller.submit(body(), scope), e => e.code === 'CHECKOUT_STORAGE_UNAVAILABLE')
    assert.equal(reloaded.calls.length, 0); assert.equal(JSON.parse(local.getItem(key)).key, f.calls[0].key)
    assert.equal(JSON.parse(session.getItem(key)).key, conflicting.key)
  })

  test('an older tab cannot downgrade a newer restarted attempt before another refresh', async () => {
    const storage = memoryStorage()
    const expired = () => Object.assign(new Error('expired'), { code: 'CHECKOUT_EXPIRED' })
    const older = fixture(async () => { throw expired() }, storage), newer = fixture(async () => { throw expired() }, storage)
    await assert.rejects(older.controller.submit(body(), scope)); await assert.rejects(newer.controller.submit(body(), scope))
    await newer.controller.restartExpired(); await assert.rejects(newer.controller.submit(body(), scope))
    await assert.rejects(older.controller.submit(body(), scope))
    assert.equal(older.calls[1].key, newer.calls[1].key)
    assert.notEqual(older.calls[0].key, newer.calls[1].key)
    const refreshed = fixture(undefined, storage); await refreshed.controller.submit(body(), scope)
    assert.equal(refreshed.calls[0].key, newer.calls[1].key)
  })

  test('shared payment-state policy prioritizes reconciliation and requires evidence for expiry', () => {
    for (const status of ['paid', 'failed', 'requires_payment', 'canceled']) assert.equal(checkoutState({ status, reconciliationRequired: true }), 'review')
    assert.equal(checkoutState({ status: 'failed' }), 'review')
    assert.equal(checkoutState({ status: 'failed', stockReleasedAt: '2026-11-09T00:00:00Z' }), 'expired')
    assert.equal(checkoutState({ status: 'paid' }), 'paid')
    assert.equal(checkoutState({ status: 'requires_payment' }), 'active')
  })
})
