import { beforeEach, describe, expect, mock, test } from 'bun:test'

// Imported only in the child process. All data is synthetic and in memory; unknown SQL fails.
const STATUSES = ['approved', 'pending', 'rejected', 'suspended'] as const
const config: any = {}
const users = new Map<string, any>()
const shops = new Map<string, any>()
const queries: { text: string; values: any[] }[] = []
let transactions = 0

const sql: any = (strings: TemplateStringsArray, ...values: any[]) => {
  const text = strings.join('?').replace(/\s+/g, ' ').trim()
  if (!text || text === "p.status = 'published' and s.status = 'approved'") return { fragment: text }
  queries.push({ text, values })
  let result: any[]
  if (text.startsWith('select * from users where id =')) result = users.has(values[0]) ? [users.get(values[0])] : []
  else if (text.startsWith('select * from shops where id =')) result = shops.has(values[0]) ? [shops.get(values[0])] : []
  else if (text.startsWith('select * from products where shop_id =') || text.startsWith('select vo.*, o.contact') || text.startsWith('select vo.* from vendor_orders')) result = []
  else if (text.startsWith('select * from payout_accounts where shop_id =')) result = [{ shop_id: values[0], status: 'not_connected', stripe_account_id: null }]
  else if (text.startsWith('update payout_accounts set')) result = []
  else if (text.startsWith('select 1 from categories')) result = [{ '?column?': 1 }]
  else if (text.startsWith('select 1 from products where slug =')) result = []
  else if (text.startsWith('insert into products')) result = [{ id: values[0], slug: values[1], shop_id: values[2], title: values[3], status: values.at(-1), images: [], tags: [] }]
  else throw new Error(`Unexpected fixture SQL: ${text}`)
  return Promise.resolve(structuredClone(result))
}
// Fulfilment starts with a locked transaction; reaching it means the shop gate was passed.
sql.begin = async () => { transactions++; throw new Error('fixture: transaction reached') }
sql.unsafe = () => { throw new Error('Raw SQL is forbidden in this suite') }
const audit = mock(async () => {})
const stripe = mock(async (path: string) => path === '/accounts' ? { id: 'acct_mocked_test' } : { url: 'https://connect.stripe.test/onboarding' })
const forbiddenExternal = mock(async () => { throw new Error('External calls are forbidden in this suite') })
mock.module('../src/lib/env', () => ({ env: config }))
mock.module('../src/lib/db', () => ({
  sql, uid: (prefix: string) => `${prefix}_fixture`, audit, getSettings: async () => ({ platformFeeRate: 0.05 }), DEFAULT_SETTINGS: {}, textArray: (v: unknown) => v, j: (v: unknown) => v,
}))
mock.module('../src/lib/services', () => ({
  stripe, stripeEnabled: () => !!config.stripeSecretKey, sendMail: mock(async () => {}), mailLayout: (_t: string, body: string) => body,
  storeFile: forbiddenExternal, verifyStripeSignature: forbiddenExternal, UPLOAD_DIR: '',
}))
globalThis.fetch = forbiddenExternal as unknown as typeof fetch
const { handle } = await import('../src/index')
const { signAccess } = await import('../src/lib/auth')

const LOCAL_TEST_MODE = { nodeEnv: 'test', allowUnpaidTestOrders: true, stripeSecretKey: '', stripeWebhookSecret: '', paymentSafetyEnabled: false }
beforeEach(() => {
  for (const k of Object.keys(config)) delete config[k]
  Object.assign(config, { jwtSecret: 'shop-status-unit-tests-only', accessTtlSec: 900, refreshTtlSec: 3600, corsOrigins: ['http://test'], webUrl: 'http://test', cookieSameSite: 'Lax', cookieSecure: false }, LOCAL_TEST_MODE)
  users.clear(); shops.clear(); queries.length = 0; transactions = 0; audit.mockClear(); stripe.mockClear(); forbiddenExternal.mockClear()
  for (const status of [...STATUSES, 'unknown']) {
    users.set(`seller-${status}`, { id: `seller-${status}`, email: `${status}@example.test`, full_name: 'Test Maker', role: 'seller', staff_role: null, shop_id: `shop-${status}`, status: 'active' })
    shops.set(`shop-${status}`, { id: `shop-${status}`, slug: `shop-${status}`, owner_id: `seller-${status}`, name: `Shop ${status}`, status: status === 'unknown' ? undefined : status, shipping: { flatRateCents: 500 }, policies: {} })
  }
})

async function call(status: string, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { authorization: `Bearer ${await signAccess(`seller-${status}`)}` }
  if (body) headers['content-type'] = 'application/json'
  const res = await handle(new Request('http://api.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }))
  return { status: res.status, json: await res.json() as any }
}
const touched = (prefix: string) => queries.some(q => q.text.startsWith(prefix))
const listing = { title: 'Hand-thrown mug', category: 'ceramics', priceCents: 2500, images: ['https://img.example.test/mug.jpg'], stock: 3, status: 'published' }

describe('shop status enforcement (D5)', () => {
  test.each(STATUSES)('a %s seller keeps read-only access to their own shop data', async (status) => {
    for (const path of ['/api/seller/shop', '/api/seller/products', '/api/seller/orders', '/api/seller/payouts']) {
      const res = await call(status, 'GET', path)
      expect(res.status, path).toBe(200)
    }
  })
  test.each([['approved', 201], ['pending', 201], ['rejected', 403], ['suspended', 403]] as const)('creating a listing as a %s shop returns %d', async (status, code) => {
    const res = await call(status, 'POST', '/api/seller/products', listing)
    expect(res.status).toBe(code)
    if (code === 403) { expect(res.json.error.code).toBe('SHOP_NOT_ACTIVE'); expect(touched('insert into products')).toBe(false) }
  })
  test.each(['rejected', 'suspended'])('a %s shop cannot edit or delete listings', async (status) => {
    for (const [method, body] of [['PUT', listing], ['DELETE', undefined]] as const) {
      const res = await call(status, method, '/api/seller/products/product-a', body)
      expect(res.status).toBe(403); expect(res.json.error.code).toBe('SHOP_NOT_ACTIVE')
    }
    expect(queries.some(q => q.text.includes('products') || q.text.includes('vendor_orders'))).toBe(false)
  })
  test.each([['approved', true], ['pending', false], ['rejected', false], ['suspended', false]] as const)('order fulfilment as a %s shop reaches the order transaction: %p', async (status, allowed) => {
    const res = await call(status, 'PATCH', '/api/seller/orders/vo-a', { status: 'shipped', carrier: 'USPS', tracking: 'track-1' })
    expect(transactions).toBe(allowed ? 1 : 0)
    if (!allowed) { expect(res.status).toBe(403); expect(res.json.error.code).toBe('SHOP_NOT_ACTIVE') }
  })
  test.each([['approved', 201], ['pending', 201], ['rejected', 403], ['suspended', 403]] as const)('payout onboarding as a %s shop returns %d', async (status, code) => {
    const res = await call(status, 'POST', '/api/seller/payouts/onboarding')
    expect(res.status).toBe(code)
    expect(touched('update payout_accounts')).toBe(code === 201)
  })
  test('a missing or unrecognized shop status is treated as not active', async () => {
    const res = await call('unknown', 'POST', '/api/seller/products', listing)
    expect(res.status).toBe(403); expect(res.json.error.code).toBe('SHOP_NOT_ACTIVE')
    expect(res.json.error.message).toContain('not active')
  })
})

describe('payout onboarding configuration (D1)', () => {
  test('missing Stripe configuration returns 503 and never activates payouts', async () => {
    Object.assign(config, { allowUnpaidTestOrders: false })
    const res = await call('approved', 'POST', '/api/seller/payouts/onboarding')
    expect(res.status).toBe(503); expect(res.json.error.code).toBe('PAYMENTS_NOT_CONFIGURED')
    expect(touched('update payout_accounts')).toBe(false); expect(stripe).not.toHaveBeenCalled()
  })
  test.each(['production', 'staging'])('%s cannot simulate onboarding even if the test flag leaks through', async (nodeEnv) => {
    Object.assign(config, { nodeEnv, allowUnpaidTestOrders: true })
    const res = await call('approved', 'POST', '/api/seller/payouts/onboarding')
    expect(res.status).toBe(503); expect(touched('update payout_accounts')).toBe(false)
  })
  test.each([['secret key only', { stripeSecretKey: 'sk_test_fixture' }], ['webhook secret only', { stripeWebhookSecret: 'whsec_fixture' }]] as const)('partial Stripe configuration (%s) is refused before any provider call', async (_label, keys) => {
    Object.assign(config, keys)
    const res = await call('approved', 'POST', '/api/seller/payouts/onboarding')
    expect(res.status).toBe(503); expect(res.json.error.code).toBe('PAYMENTS_NOT_CONFIGURED')
    expect(stripe).not.toHaveBeenCalled(); expect(touched('update payout_accounts')).toBe(false)
  })
  test('real onboarding waits for payment safety activation, like checkout and webhooks', async () => {
    Object.assign(config, { allowUnpaidTestOrders: false, stripeSecretKey: 'sk_test_fixture', stripeWebhookSecret: 'whsec_fixture', paymentSafetyEnabled: false })
    const res = await call('approved', 'POST', '/api/seller/payouts/onboarding')
    expect(res.status).toBe(503); expect(res.json.error.code).toBe('PAYMENT_SAFETY_DISABLED'); expect(stripe).not.toHaveBeenCalled()
  })
  test('explicit local test mode keeps the existing simulated response', async () => {
    const res = await call('approved', 'POST', '/api/seller/payouts/onboarding')
    expect(res).toEqual({ status: 201, json: { data: { url: null } } })
    expect(queries.find(q => q.text.startsWith('update payout_accounts'))?.values).toEqual(['shop-approved'])
    expect(audit).toHaveBeenCalledWith('approved@example.test', 'Payout account marked active (local test mode, no Stripe)')
  })
  test('complete Stripe configuration keeps the existing onboarding link response', async () => {
    Object.assign(config, { allowUnpaidTestOrders: false, stripeSecretKey: 'sk_test_fixture', stripeWebhookSecret: 'whsec_fixture', paymentSafetyEnabled: true })
    const res = await call('approved', 'POST', '/api/seller/payouts/onboarding')
    expect(res).toEqual({ status: 201, json: { data: { url: 'https://connect.stripe.test/onboarding' } } })
    expect(stripe.mock.calls.map(c => c[0])).toEqual(['/accounts', '/account_links'])
  })
})
