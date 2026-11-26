// Offline: every request is answered by a mocked fetch. No database, no network, no env file.
import { describe, expect, test } from 'bun:test'
import {
  ApiClient, assertLocalApi, DEMO_BUYER_EMAIL, DEMO_CATEGORIES, DEMO_PRODUCTS, DEMO_SELLER_EMAIL,
  placeholderPng, populateDemoData, type FetchLike,
} from '../scripts/demo-populate-core'
import { SetupCheckError } from '../scripts/supabase-env'

const check = (fn: () => unknown) => { try { fn() } catch (e) { return e instanceof SetupCheckError ? e.check : 'other' } return 'none' }

describe('demo:populate loopback guard', () => {
  test('accepts the local API on loopback over http', () => {
    expect(assertLocalApi('http://localhost:4000')).toBe('http://localhost:4000')
    expect(assertLocalApi('http://127.0.0.1:4000/')).toBe('http://127.0.0.1:4000')
    expect(assertLocalApi('http://[::1]:4000')).toBe('http://[::1]:4000')
  })
  test('refuses anything that is not the local API', () => {
    for (const url of ['https://api.voxbazaar.com', 'http://api.voxbazaar.com:4000', 'http://192.168.1.10:4000', 'http://localhost.evil.com:4000',
      'http://user:pw@localhost:4000', 'http://localhost:4000/api', 'http://localhost:4000/?x=1', 'postgres://localhost:5432/db', 'not a url'])
      expect(check(() => assertLocalApi(url))).toBe('api-base-url')
  })
})

// ---------- A fake API that records writes ----------
interface FakeState { categories: { slug: string; name: string }[]; users: { email: string }[]; shops: any[]; products: { title: string }[] }
function fakeApi(state: FakeState) {
  const writes: string[] = []
  const reply = (status: number, data: unknown) => ({ status, json: async () => (status >= 400 ? { error: { code: 'TEST', message: 'x' } } : { data, meta: {} }) })
  const fetchImpl: FetchLike = async (input, init) => {
    const { pathname, searchParams } = new URL(input)
    const method = init?.method || 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    const q = (searchParams.get('q') || '').toLowerCase()
    const headers = (init?.headers || {}) as Record<string, string>
    if (pathname === '/api/admin/categories' && method === 'GET') return reply(200, state.categories)
    if (pathname === '/api/admin/categories' && method === 'POST') {
      writes.push('category:' + body.slug); state.categories.push({ slug: body.slug, name: body.name }); return reply(200, body)
    }
    if (pathname === '/api/admin/users') return reply(200, state.users.filter((u) => u.email.toLowerCase().includes(q)))
    if (pathname === '/api/admin/sellers') return reply(200, state.shops.filter((s) => s.owner.email.toLowerCase().includes(q)))
    if (pathname === '/api/seller/applications' && method === 'POST') {
      writes.push('seller:' + body.email); state.users.push({ email: body.email })
      state.shops.push({ id: 'shp_demo', status: 'pending', owner: { email: body.email } })
      return reply(200, { accessToken: 'seller-access', refreshToken: 'seller-refresh' })
    }
    if (pathname.startsWith('/api/admin/sellers/') && method === 'PATCH') {
      // Staff writes must carry the bound staff token, exactly as Marketplace Admin sends it.
      if (headers['x-staff-token'] !== 'staff-token') return reply(401, null)
      writes.push('approve:' + pathname.split('/').pop() + ':' + body.status)
      state.shops[0].status = body.status; return reply(200, state.shops[0])
    }
    if (pathname === '/api/seller/products' && method === 'GET') return reply(200, state.products)
    if (pathname === '/api/seller/products' && method === 'POST') {
      if (headers.authorization !== 'Bearer seller-access') return reply(401, null)
      writes.push('product:' + body.title); state.products.push({ title: body.title }); return reply(200, body)
    }
    if (pathname === '/api/media' && method === 'POST') { writes.push('media'); return reply(200, { url: 'http://localhost:4000/uploads/demo.png' }) }
    if (pathname === '/api/auth/register' && method === 'POST') { writes.push('buyer:' + body.email); state.users.push({ email: body.email }); return reply(200, { accessToken: 'buyer' }) }
    if (pathname === '/api/auth/login' && method === 'POST') return reply(200, { accessToken: 'seller-access' })
    throw new Error('unexpected request: ' + method + ' ' + pathname)
  }
  return { writes, client: new ApiClient('http://localhost:4000', fetchImpl) }
}
const emptyState = (): FakeState => ({ categories: [], users: [], shops: [], products: [] })
const admin = { accessToken: 'admin-access', staffToken: 'staff-token' }
const run = (client: ApiClient, extra: Record<string, unknown> = {}) =>
  populateDemoData({ client, admin, sellerPassword: 'DemoPass12345x', buyerPassword: 'DemoPass54321x', makeFormData: () => new FormData(), ...extra })

describe('demo:populate on an empty database', () => {
  test('creates the categories, the seller, the approval, 6 listings and the buyer', async () => {
    const state = emptyState(), { client, writes } = fakeApi(state)
    const counts = await run(client)
    expect(counts).toMatchObject({ categoriesCreated: 4, categoriesSkipped: 0, sellerCreated: true, shopApproved: true, productsCreated: 6, productsSkipped: 0, buyerCreated: true })
    expect(writes.filter((w) => w.startsWith('category:'))).toEqual(DEMO_CATEGORIES.map((c) => 'category:' + c.slug))
    expect(writes).toContain('seller:' + DEMO_SELLER_EMAIL)
    expect(writes).toContain('approve:shp_demo:approved')
    expect(writes).toContain('buyer:' + DEMO_BUYER_EMAIL)
    expect(state.products.map((p) => p.title)).toEqual(DEMO_PRODUCTS.map((p) => p.title))
  })
  test('every listing has integer-cent prices, stock 5-20 and a known category', async () => {
    const slugs = new Set(DEMO_CATEGORIES.map((c) => c.slug))
    expect(DEMO_PRODUCTS).toHaveLength(6)
    for (const p of DEMO_PRODUCTS) {
      expect(Number.isInteger(p.priceCents)).toBe(true)
      expect(p.priceCents).toBeGreaterThanOrEqual(100)
      expect(p.stock).toBeGreaterThanOrEqual(5)
      expect(p.stock).toBeLessThanOrEqual(20)
      expect(slugs.has(p.category)).toBe(true)
    }
    expect(new Set(DEMO_PRODUCTS.map((p) => p.category)).size).toBe(4)
  })
})

describe('demo:populate is idempotent', () => {
  test('a second run on the same database writes nothing', async () => {
    const state = emptyState()
    await run(fakeApi(state).client)
    const { client, writes } = fakeApi(state)
    const counts = await run(client, { existingSellerPassword: async () => 'DemoPass12345x' })
    expect(counts).toMatchObject({ categoriesCreated: 0, categoriesSkipped: 4, sellerCreated: false, shopApproved: false, productsCreated: 0, productsSkipped: 6, buyerCreated: false })
    expect(writes).toEqual([])
  })
  test('it fills in only what is missing', async () => {
    const state: FakeState = { categories: [DEMO_CATEGORIES[0], DEMO_CATEGORIES[2]], users: [{ email: DEMO_BUYER_EMAIL }], shops: [], products: [] }
    const { client, writes } = fakeApi(state)
    const counts = await run(client)
    expect(counts).toMatchObject({ categoriesCreated: 2, categoriesSkipped: 2, sellerCreated: true, productsCreated: 6, buyerCreated: false })
    expect(writes.filter((w) => w.startsWith('category:'))).toEqual(['category:kitchen-dining', 'category:art-decor'])
    expect(writes.some((w) => w.startsWith('buyer:'))).toBe(false)
  })
  test('an existing seller without its password skips the listings instead of failing', async () => {
    const state: FakeState = { categories: [...DEMO_CATEGORIES], users: [{ email: DEMO_SELLER_EMAIL }], shops: [{ id: 'shp_demo', status: 'approved', owner: { email: DEMO_SELLER_EMAIL } }], products: [] }
    const { client, writes } = fakeApi(state)
    const counts = await run(client, { existingSellerPassword: async () => '  ' })
    expect(counts).toMatchObject({ sellerCreated: false, productsCreated: 0, productsUnavailable: true })
    expect(writes.some((w) => w.startsWith('product:'))).toBe(false)
  })
  test('a failing request reports the route, status and error code, never a credential', async () => {
    const failing = new ApiClient('http://localhost:4000', async () => ({ status: 403, json: async () => ({ error: { code: 'FORBIDDEN', message: 'no' } }) }))
    await expect(run(failing)).rejects.toThrow('categories-list-403-FORBIDDEN')
  })
})

describe('placeholder photo', () => {
  test('is a real PNG the media route can sniff', () => {
    const png = placeholderPng([200, 180, 150], 64)
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    expect(new TextDecoder().decode(png.slice(12, 16))).toBe('IHDR')
    expect(new DataView(png.buffer, png.byteOffset).getUint32(16)).toBe(64)
    expect(new TextDecoder().decode(png.slice(-8, -4))).toBe('IEND')
  })
})
