// Unit tests for small safety rules: the sign-in redirect, plain-language API errors and the dev-accounts flag.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

const { safeNextPath } = await import('../../src/lib/safeNext.js')
const errors = await import('../../src/lib/apiErrors.ts')

describe('sign-in redirect (unit)', () => {
  const next = (value) => safeNextPath(new URLSearchParams(value == null ? '' : { next: value }))
  test('same-site paths are kept', () => {
    for (const p of ['/', '/account', '/studio/orders?filter=open', '/admin/orders#top']) assert.equal(next(p), p)
  })
  test('anything that could leave the site is refused', () => {
    for (const p of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', 'evil.example', '/ok\nevil', '/ok\u0000x', '']) assert.equal(next(p), null, JSON.stringify(p))
    assert.equal(next(null), null)
  })
})

describe('plain-language API errors (unit)', () => {
  const apiError = { status: 503, code: 'PAYMENTS_NOT_CONFIGURED', message: 'Payments are not configured.', details: [{ field: 'x', message: 'y' }] }
  test('a mapped code gets the friendly message and keeps status, code and details', () => {
    const shown = errors.explainError(apiError, errors.CHECKOUT_ERRORS)
    assert.match(shown.message, /Your bag is saved/)
    assert.doesNotMatch(shown.message, /No order was placed|weren.t charged/)
    assert.deepEqual([shown.status, shown.code, shown.details], [503, 'PAYMENTS_NOT_CONFIGURED', apiError.details])
  })
  test('unmapped codes keep the server message unchanged', () => {
    const shopError = { status: 403, code: 'SHOP_NOT_ACTIVE', message: 'Your shop is suspended. This action isn’t available right now.' }
    assert.equal(errors.explainError(shopError, errors.SELLER_ORDER_ERRORS), shopError)
    assert.equal(errors.explainError(null, errors.SELLER_ORDER_ERRORS), null)
  })
  test('payment-configuration failures on resume acknowledge the existing order', () => {
    for (const code of ['PAYMENTS_NOT_CONFIGURED', 'PAYMENT_SAFETY_DISABLED']) {
      const shown = errors.explainError({ ...apiError, code }, errors.CHECKOUT_RESUME_ERRORS)
      assert.match(shown.message, /existing order is saved/)
      assert.doesNotMatch(shown.message, /No order was placed|weren.t charged/)
      assert.equal(shown.code, code)
    }
  })
  test('refund and cancellation messages never claim the money moved', () => {
    for (const map of [errors.SELLER_ORDER_ERRORS, errors.ADMIN_REFUND_ERRORS]) {
      for (const code of ['REFUND_REQUIRES_RECONCILIATION', 'PAYMENT_PROVIDER_ERROR']) assert.match(map[code], /not been cancelled|nothing was (recorded|refunded)/i, code)
    }
  })
})

describe('demo accounts flag (unit)', () => {
  const load = async (nodeEnv, flag, n) => {
    process.env.NODE_ENV = nodeEnv
    if (flag == null) delete process.env.NEXT_PUBLIC_SHOW_DEV_ACCOUNTS; else process.env.NEXT_PUBLIC_SHOW_DEV_ACCOUNTS = flag
    return (await import(`../../src/config.js?case=${n}`)).config.showDevAccounts
  }
  test('production builds never show demo accounts, even with the flag on', async () => assert.equal(await load('production', 'true', 1), false))
  test('development shows them only when the flag is on', async () => {
    assert.equal(await load('development', 'true', 2), true)
    assert.equal(await load('development', undefined, 3), false)
  })
})
