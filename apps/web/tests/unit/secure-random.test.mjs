import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { localId, secureRandomUUID, hasSecurePaymentCrypto } from '../../src/lib/secureRandom.ts'
import { createCheckoutSubmission } from '../../src/lib/checkoutSubmission.ts'

// Models a plain-HTTP LAN page: no crypto.randomUUID and no crypto.subtle, but crypto.getRandomValues still works.
const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
const hadSecureFlag = Object.prototype.hasOwnProperty.call(globalThis, 'isSecureContext')
const originalSecureFlag = globalThis.isSecureContext
function insecureLan({ getRandomValues = true } = {}) {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: getRandomValues ? { getRandomValues: a => webcrypto.getRandomValues(a) } : {} })
  globalThis.isSecureContext = false
}
afterEach(() => {
  Object.defineProperty(globalThis, 'crypto', original)
  if (hadSecureFlag) globalThis.isSecureContext = originalSecureFlag; else delete globalThis.isSecureContext
})
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('non-sensitive identifiers on a plain-HTTP LAN preview', () => {
  test('localId still uses the secure generator (getRandomValues) when randomUUID is missing', () => {
    insecureLan()
    const ids = new Set(Array.from({ length: 500 }, localId))
    assert.equal(ids.size, 500)
    for (const id of ids) assert.match(id, UUID_V4)
  })
  test('localId never throws, even without any Web Crypto', () => {
    insecureLan({ getRandomValues: false })
    const a = localId(), b = localId()
    assert.match(a, /^local-/); assert.notEqual(a, b)
  })
  test('in a secure context localId is a native random UUID', () => {
    assert.match(localId(), UUID_V4)
  })
})

describe('payment-sensitive keys require a secure context', () => {
  test('secureRandomUUID fails safely over HTTP instead of using weaker randomness', () => {
    insecureLan()
    assert.equal(hasSecurePaymentCrypto(), false)
    assert.throws(() => secureRandomUUID(), e => e.code === 'SECURE_CONTEXT_REQUIRED' && /HTTPS/.test(e.message))
  })
  test('an explicit isSecureContext=false wins even if the APIs exist', () => {
    globalThis.isSecureContext = false
    assert.equal(hasSecurePaymentCrypto(), false)
  })
  test('in a secure context it returns a UUID', () => {
    assert.equal(hasSecurePaymentCrypto(), true); assert.match(secureRandomUUID(), UUID_V4)
  })
  test('checkout submission refuses before any request or storage write, with an HTTPS explanation', async () => {
    insecureLan()
    const writes = [], calls = []
    const controller = createCheckoutSubmission({
      create: async (...args) => { calls.push(args); return {} },
      storage: () => ({ getItem: () => null, setItem: (k, v) => writes.push([k, v]), removeItem: () => {} }),
    })
    await assert.rejects(controller.submit({ items: [] }, 'scope'), e => e.code === 'SECURE_CONTEXT_REQUIRED' && /HTTPS/.test(e.message) && /Nothing was submitted/.test(e.message))
    assert.equal(calls.length, 0); assert.equal(writes.length, 0)
    assert.equal(controller.getState().phase, 'error'); assert.equal(controller.getState().error.code, 'SECURE_CONTEXT_REQUIRED')
  })
})
