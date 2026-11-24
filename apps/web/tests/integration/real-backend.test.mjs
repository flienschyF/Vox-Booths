// REQUIRES A REAL BACKEND, with PostgreSQL behind it. Skipped unless explicitly configured; never run against production.
// These are the checks the mock-backed suites cannot make: what the API itself allows. They call the API directly.
//
//   VB_INTEGRATION_API_URL       the API base URL, e.g. http://localhost:4000 (not the web app)
//   VB_INTEGRATION_ACCOUNTS      absolute path to a JSON file outside the repository with the synthetic accounts. Either
//                                the API seed's credentials file as written (an array of { id, email, password, role,
//                                staff }), or an object keyed by role: { "buyerA": { "email", "password" }, "buyerB",
//                                "sellerA", "sellerB", "sellerSuspended"?, "sellerSpare"?, "moderator", "support", "superAdmin" }
//   VB_INTEGRATION_ALLOW_WRITES  "1" to also run checks that change data (product saves, cross-tenant write attempts, a
//                                temporary shop suspension, unpaid test orders). Honoured only for a loopback API
//                                (localhost / 127.0.0.1 / ::1) backed by a disposable database.
// Production and Supabase hosts are always refused. Stripe: no payment is ever confirmed; order checks need Stripe test
// keys or the API's explicit local no-charge mode, otherwise the API answers 503 and the check reports itself skipped.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { missingFields } from '../support/contract.mjs'

const API = (process.env.VB_INTEGRATION_API_URL || '').replace(/\/$/, '')
let apiHost = ''
function configProblem() {
  if (!API || !process.env.VB_INTEGRATION_ACCOUNTS) return 'set VB_INTEGRATION_API_URL and VB_INTEGRATION_ACCOUNTS to run against a real backend'
  let url; try { url = new URL(API) } catch { return 'VB_INTEGRATION_API_URL is not a URL' }
  apiHost = url.hostname.replace(/^\[|\]$/g, '')
  if (/(^|\.)voxbazaar\.com$/i.test(apiHost) || /(^|\.)supabase\.(co|com|net|in)$/i.test(apiHost)) return 'refusing to run integration checks against a production or Supabase host'
  return null
}
// node:test requires false (not null) to enable a configured suite.
const skip = configProblem() || false
const required = process.env.VB_MVP_ACCEPTANCE_REQUIRED === '1'
if (required && skip) throw new Error('MVP_REQUIRED_PREREQUISITE: real loopback API and synthetic account file are required')
const loopback = ['localhost', '127.0.0.1', '::1'].includes(apiHost)
const WRITES = process.env.VB_INTEGRATION_ALLOW_WRITES === '1' && loopback
/** Skip reason for data-changing checks, or false when they may run. */
const writeSkip = WRITES ? false : process.env.VB_INTEGRATION_ALLOW_WRITES === '1'
  ? 'writes run only against a loopback API backed by a disposable database' : 'needs VB_INTEGRATION_ALLOW_WRITES=1'
if (required && (writeSkip || !loopback)) throw new Error('MVP_REQUIRED_PREREQUISITE: explicit disposable loopback writes required')
const unavailable = (t,reason) => { if(required) throw new Error('MVP_REQUIRED_PREREQUISITE: '+reason);return t.skip(reason) }

/** Accepts the API seed's credentials array as written, or an object keyed by role name. */
function loadAccounts(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, '')) // Windows PowerShell writes UTF-8 with a BOM
  if (!Array.isArray(raw)) return raw
  const sellers = raw.filter((a) => a.role === 'seller').sort((a, b) => a.email.localeCompare(b.email))
  const staff = (role) => raw.find((a) => a.staff === role)
  return { buyerA: raw.find((a) => a.id === 'usr_buyer_a'), buyerB: raw.find((a) => a.id === 'usr_buyer_b'), sellerA: sellers[0], sellerB: sellers[1],
    sellerSpare: sellers.length > 2 ? sellers.at(-1) : undefined, moderator: staff('moderator'), support: staff('support'), superAdmin: staff('super_admin') }
}
const accounts = skip ? {} : loadAccounts(process.env.VB_INTEGRATION_ACCOUNTS)

async function call(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000), redirect:'error' })
  const json = await res.json().catch(() => null)
  return { status: res.status, data: json?.data, error: json?.error }
}
const sessions = {}
async function signIn(name) {
  if (sessions[name]) return sessions[name]
  const a = accounts[name]; if (!a) throw new Error(`accounts file has no "${name}"`)
  const res = await call('POST', '/api/auth/login', { body: { email: a.email, password: a.password, client: 'mobile' } })
  assert.equal(res.status, 200, `${name} can sign in`)
  return (sessions[name] = { token: res.data.accessToken, refreshToken: res.data.refreshToken, user: res.data.user })
}
/** Simple in-stock listings (no options, no required personalization) from distinct shops. */
async function simpleListings(count) {
  const picks = []
  for (const p of (await call('GET', '/api/products?limit=60&tags=in-stock')).data) if (!picks.some((x) => x.shop.id === p.shop.id) && !p.variants && !p.personalization?.required) picks.push(p)
  return picks.slice(0, count)
}
const orderBody = (listings, email, fullName) => ({ items: listings.map((p) => ({ productId: p.id, quantity: 1 })), delivery: {},
  contact: { email, fullName }, address: { line1: '1 Example St', city: 'Richmond', state: 'VA', zip: '23219' } })
const productBody = (p, extra = {}) => ({ title: p.title, category: p.category, description: p.description, materials: p.materials, priceCents: p.priceCents, salePriceCents: p.salePriceCents,
  stock: p.stock, images: p.images, videoUrl: p.videoUrl, variants: p.variants, personalization: p.personalization, processingDays: p.processingDays, weightOz: p.weightOz,
  dimensions: p.dimensions, status: p.status, madeToOrder: p.stock == null && !p.variants?.options?.some((o) => o.stock != null), vintage: p.tags?.includes('vintage'), updatedAt: p.updatedAt, ...extra })

describe('real backend: sessions', { skip }, () => {
  test('a refresh token works once: two simultaneous refreshes, exactly one succeeds', async () => {
    const a = accounts.buyerA
    const login = await call('POST', '/api/auth/login', { body: { email: a.email, password: a.password, client: 'mobile' } })
    const results = await Promise.all([1, 2].map(() => call('POST', '/api/auth/refresh', { body: { refreshToken: login.data.refreshToken } })))
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 401])
  })
})

describe('real backend: buyer privacy (scenario 1)', { skip }, () => {
  test('Buyer A cannot view Buyer B’s private order', async (t) => {
    const a = await signIn('buyerA'), b = await signIn('buyerB')
    let [order] = (await call('GET', '/api/orders', { token: b.token })).data
    if (!order && WRITES) {
      // The seed creates no orders: Buyer B places one (unpaid; no payment is confirmed).
      const placed = await call('POST', '/api/orders', { token: b.token, headers: { 'Idempotency-Key': crypto.randomUUID() }, body: orderBody(await simpleListings(1), b.user.email, b.user.fullName) })
      if (placed.status === 503) return unavailable(t,`payments are switched off on this API (${placed.error.code}); no order to check`)
      assert.equal(placed.status, 201); order = placed.data.order
    }
    if (!order) return unavailable(t,writeSkip ? `Buyer B has no order and creating one ${writeSkip}` : 'Buyer B has no order')
    assert.deepEqual(missingFields('order', order), [])
    assert.equal((await call('GET', `/api/orders/${order.id}`, { token: a.token })).status, 403)
    assert.equal((await call('GET', `/api/orders/${order.id}`)).status, 403, 'anonymous without the access key')
    assert.ok(!(await call('GET', '/api/orders', { token: a.token })).data.some((o) => o.id === order.id))
  })
})

describe('real backend: seller isolation (scenario 2)', { skip }, () => {
  test('Seller A cannot read Seller B’s product through the seller API', async () => {
    const a = await signIn('sellerA'), b = await signIn('sellerB')
    const [product] = (await call('GET', '/api/seller/products', { token: b.token })).data
    assert.ok(product, 'Seller B has a product')
    assert.equal((await call('GET', `/api/seller/products/${product.id}`, { token: a.token })).status, 404)
  })
  test('Seller A cannot edit or delete Seller B’s product', { skip: writeSkip }, async () => {
    const a = await signIn('sellerA'), b = await signIn('sellerB')
    const [product] = (await call('GET', '/api/seller/products', { token: b.token })).data
    const edit = await call('PUT', `/api/seller/products/${product.id}`, { token: a.token, body: productBody(product, { title: 'Changed by another shop' }) })
    assert.equal(edit.status, 404)
    await call('DELETE', `/api/seller/products/${product.id}`, { token: a.token })
    const after = await call('GET', `/api/seller/products/${product.id}`, { token: b.token })
    assert.equal(after.status, 200, 'still exists'); assert.equal(after.data.title, product.title, 'unchanged')
  })
})

describe('real backend: suspended sellers (scenario 3)', { skip }, () => {
  test('a suspended seller can read but not change listings, orders or payouts', async (t) => {
    // Use an already-suspended account if given; otherwise (writes only) suspend a spare seller's shop and reinstate it after.
    let name = 'sellerSuspended', reinstate = null
    if (!accounts.sellerSuspended) {
      if (writeSkip || !accounts.sellerSpare) return unavailable(t,accounts.sellerSpare ? `no suspended seller, and suspending one ${writeSkip}` : 'the accounts file has no suspended or spare seller')
      name = 'sellerSpare'
      const admin = await signIn('superAdmin'), shopId = (await signIn(name)).user.shopId
      const suspended = await call('PATCH', `/api/admin/sellers/${shopId}`, { token: admin.token, body: { status: 'suspended', reason: 'Integration test: temporary suspension' } })
      assert.equal(suspended.status, 200)
      // Approval sends the digest of the verification the reviewer saw (review_shop refuses a stale one with 409).
      reinstate = async () => {
        const shop = (await call('GET', '/api/admin/sellers', { token: admin.token })).data?.find((s) => s.id === shopId)
        return call('PATCH', `/api/admin/sellers/${shopId}`, { token: admin.token, body: { status: 'approved', verificationDigest: shop?.verificationDetail?.digest ?? null } })
      }
    }
    try {
      const s = await signIn(name)
      assert.equal((await call('GET', '/api/seller/shop', { token: s.token })).status, 200)
      assert.equal((await call('GET', '/api/seller/products', { token: s.token })).status, 200)
      for (const [method, path] of [['PATCH', '/api/seller/orders/not-an-order'], ['POST', '/api/seller/payouts/onboarding'], ['PUT', '/api/seller/shipping']]) {
        const res = await call(method, path, { token: s.token, body: {} })
        assert.equal(res.status, 403, `${method} ${path}`); assert.equal(res.error?.code, 'SHOP_NOT_ACTIVE')
      }
      if (WRITES) {
        const res = await call('POST', '/api/seller/products', { token: s.token, body: { title: 'Should not be created', category: 'x', priceCents: 1000, images: ['https://example.com/x.jpg'], stock: 1 } })
        assert.equal(res.status, 403); assert.equal(res.error?.code, 'SHOP_NOT_ACTIVE')
      }
    } finally { if (reinstate) assert.equal((await reinstate()).status, 200, 'shop reinstated') }
  })
})

describe('real backend: staff roles (scenario 4)', { skip }, () => {
  // [role, endpoint, expected status]. Read-only requests.
  const MATRIX = [
    ['superAdmin', '/api/admin/orders', 200], ['superAdmin', '/api/admin/settings', 200], ['superAdmin', '/api/admin/audit', 200], ['superAdmin', '/api/admin/reports', 200],
    ['moderator', '/api/admin/reports', 200], ['moderator', '/api/admin/products', 200], ['moderator', '/api/admin/orders', 403], ['moderator', '/api/admin/settings', 403], ['moderator', '/api/admin/audit', 403], ['moderator', '/api/admin/users', 403],
    ['support', '/api/admin/orders', 200], ['support', '/api/admin/users', 200], ['support', '/api/admin/reports', 403], ['support', '/api/admin/products', 403], ['support', '/api/admin/settings', 403], ['support', '/api/admin/audit', 403],
    ['buyerA', '/api/admin/stats', 403], ['sellerA', '/api/admin/stats', 403],
  ]
  test('each role gets exactly its admin endpoints', async () => {
    const wrong = []
    for (const [role, path, expected] of MATRIX) { const { token } = await signIn(role); const { status } = await call('GET', path, { token }); if (status !== expected) wrong.push(`${role} ${path}: ${status}, expected ${expected}`) }
    assert.deepEqual(wrong, [])
    assert.equal((await call('GET', '/api/admin/stats')).status, 401, 'anonymous')
  })
  test('moderators get stats without buyers’ recent orders (D6)', async () => {
    const { token } = await signIn('moderator')
    const stats = await call('GET', '/api/admin/stats', { token })
    assert.equal(stats.status, 200); assert.deepEqual(stats.data.recentOrders, [])
  })
})

describe('real backend: concurrent product saves (scenario 5)', { skip }, () => {
  test('two saves from the same version: one applies, the other gets 409; no version is 422', { skip: writeSkip }, async () => {
    const { token } = await signIn('sellerA')
    const [product] = (await call('GET', '/api/seller/products', { token })).data
    const body = productBody(product)
    const results = await Promise.all([1, 2].map(() => call('PUT', `/api/seller/products/${product.id}`, { token, body })))
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
    assert.equal(results.find((r) => r.status === 409).error.code, 'PRODUCT_CHANGED')
    const { updatedAt, ...withoutVersion } = body
    const missing = await call('PUT', `/api/seller/products/${product.id}`, { token, body: withoutVersion })
    assert.equal(missing.status, 422); assert.ok(missing.error.details.some((d) => d.field === 'updatedAt'))
  })
})

describe('real backend: three-maker checkout (scenario 6)', { skip }, () => {
  test('a quote for three makers has one group per maker and consistent totals', async () => {
    const picks = await simpleListings(3); assert.equal(picks.length, 3, 'three makers with simple in-stock listings')
    const quote = (await call('POST', '/api/checkout/quote', { body: { items: picks.map((p) => ({ productId: p.id, quantity: 1 })), destination: { state: 'VA', zip: '23219' } } })).data
    assert.deepEqual(missingFields('quote', quote), [])
    assert.equal(quote.shops.length, 3); assert.deepEqual(quote.errors, [])
    assert.equal(quote.itemsCents, quote.shops.reduce((a, s) => a + s.subtotalCents, 0))
    assert.equal(quote.totalCents, quote.itemsCents + quote.shippingCents + quote.taxCents)
  })
  test('an order for three makers creates one shop order per maker (payment not confirmed)', { skip: writeSkip }, async (t) => {
    const key=crypto.randomUUID(),body=orderBody(await simpleListings(3), 'integration.guest@example.com', 'Integration Guest')
    const res = await call('POST', '/api/orders', { body,headers:{'Idempotency-Key':key} })
    if (res.status === 503) return unavailable(t,`payments are switched off on this API (${res.error.code}); order structure not verifiable`)
    assert.equal(res.status, 201)
    const { order, payment } = res.data
    assert.deepEqual(missingFields('order', order), [])
    assert.equal(order.vendorOrders.length, 3); assert.equal(new Set(order.vendorOrders.map((v) => v.shopId)).size, 3)
    assert.equal(order.itemsCents, order.vendorOrders.reduce((a, v) => a + v.subtotalCents, 0))
    for (const v of order.vendorOrders) assert.equal(v.payoutCents, v.subtotalCents + v.shippingCents - v.platformFeeCents)
    assert.ok(payment.mode === 'stripe' ? order.payment.status === 'requires_payment' : order.payment.provider === 'none', 'never reported as paid by Stripe here')
    const replay=await call('POST','/api/orders?recover=1',{body,headers:{'Idempotency-Key':key}})
    assert.equal(replay.status,201);assert.equal(replay.data.order.id,order.id)
  })
})
