// MOCK-BACKED browser tests for the Buyer Marketplace (production build of apps/web + in-memory fixture API).
// No payment is ever completed: the fixture has payments switched off, like an API without Stripe configured.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { hydrated, setupBrowserSuite, text } from '../support/browser.mjs'
import { FIXTURE_PASSWORD } from '../support/fixture-api/server.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open, until } = suite
const BAG_KEY = 'voxbazaar-bag-v2'
const line = (productId, slug) => ({ productId, slug, variant: null, personalization: null, quantity: 1, key: productId })
// Three makers: Blue Ridge Clayworks, Green Mountain Woodshop, Loom & Thread.
const THREE_SHOP_BAG = { items: [line('prd_001', 'tenmoku-glazed-tea-bowl'), line('prd_007', 'hand-carved-walnut-serving-bowl'), line('prd_012', 'indigo-hand-dyed-table-runner')], delivery: {} }

async function signIn(email) {
  const { page, context } = await open('/login')
  await hydrated(page, 'form button[type=submit]')
  await page.fill('#login-email', email); await page.fill('#login-password', FIXTURE_PASSWORD)
  await page.click('form button[type=submit]:has-text("Sign in")')
  await until(() => !new URL(page.url()).pathname.startsWith('/login'), 8000)
  await page.waitForLoadState('networkidle')
  return { page, context }
}

describe('buyer marketplace (mock-backed)', { skip: suite.skip }, () => {
  beforeEach(() => api.reset('busy'))

  test('Shop All lists products, and a category in the URL filters through the API', async () => {
    const all = await open('/products')
    assert.ok(await all.page.locator('main a[href^="/product/"]').count() >= 12, 'listing cards rendered')
    // Pick a real category from the fixture, then compare the page with the API's own count for it.
    const cats = (await (await fetch(api.url + '/api/categories')).json()).data
    const cat = cats.find((c) => c.productCount > 0 && c.productCount < 24)
    api.clearRequests()
    const filtered = await open('/products?category=' + cat.slug)
    const call = api.requests((r) => r.path === '/api/products').at(-1)
    assert.equal(call?.query.category, cat.slug)
    assert.equal(await filtered.page.locator('main a[href^="/product/"]').count(), cat.productCount, cat.slug)
  })

  test('a product page shows the listing and adds it to the bag', async () => {
    const { page } = await open('/product/tenmoku-glazed-tea-bowl')
    assert.equal(await text(page.locator('main h1')), 'Tenmoku Glazed Tea Bowl')
    assert.match(await text(page.locator('main')), /\$28\.00/); assert.match(await text(page.locator('main')), /Blue Ridge Clayworks/)
    await hydrated(page, 'main button')
    await page.locator('main button:has-text("Add to bag")').first().click()
    const bag = await until(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').items?.length, BAG_KEY))
    assert.equal(bag, 1)
  })

  test('a bag with items from three makers is quoted and shown per maker', async () => {
    api.clearRequests()
    const { page } = await open('/cart', { storage: { [BAG_KEY]: THREE_SHOP_BAG } })
    await until(async () => (await page.locator('.vb-bag-group').count()) === 3)
    const shops = await page.locator('.vb-bag-shop b').allTextContents()
    assert.deepEqual(shops.sort(), ['Blue Ridge Clayworks', 'Green Mountain Woodshop', 'Loom & Thread'])
    const quote = api.requests((r) => r.path === '/api/checkout/quote').at(-1)
    assert.equal(quote.body.items.length, 3, 'one quote request with all three lines')
  })

  test('checkout field errors come from the API and nothing is ordered', async () => {
    const { page } = await open('/checkout', { storage: { [BAG_KEY]: THREE_SHOP_BAG } })
    await hydrated(page, 'form.vb-commerce-columns button[type=submit]')
    await page.getByLabel('Email').first().fill('buyer.a@example.com')
    await page.locator('form.vb-commerce-columns button[type=submit]').first().click(); await page.waitForTimeout(600)
    assert.match(await text(page.locator('.vb-form-error')), /check the highlighted fields/i)
    assert.ok(await page.locator('[aria-invalid=true]').count() >= 2, 'fields marked invalid')
    assert.equal(new URL(page.url()).pathname, '/checkout')
  })

  test('checkout with payments switched off explains it, keeps the bag and creates no order', async () => {
    const { page } = await open('/checkout', { storage: { [BAG_KEY]: THREE_SHOP_BAG } })
    await hydrated(page, 'form.vb-commerce-columns button[type=submit]')
    for (const [label, value] of [['Email', 'buyer.a@example.com'], ['Full name', 'Avery Buyer'], ['Street address', '1 Example St'], ['City', 'Richmond'], ['ZIP', '23219']]) await page.getByLabel(label, { exact: false }).first().fill(value)
    await page.locator('form.vb-commerce-columns select').first().selectOption('VA')
    await page.waitForTimeout(400)
    await page.locator('form.vb-commerce-columns button[type=submit]').first().click(); await page.waitForTimeout(800)
    assert.match(await text(page.locator('.vb-form-error')), /No order was placed, you weren’t charged, and your bag is saved/)
    assert.equal(new URL(page.url()).pathname, '/checkout')
    assert.equal(await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').items?.length, BAG_KEY), 3)
    assert.equal(api.requests((r) => r.method === 'POST' && r.path === '/api/orders').length, 1)
  })

  test('My Orders lists only the signed-in buyer’s orders', async () => {
    const { page } = await signIn('buyer.a@example.com')
    await page.goto(suite.url + '/account', { waitUntil: 'networkidle' })
    const body = await text(page.locator('main'))
    assert.match(body, /VB-FXA001/); assert.doesNotMatch(body, /VB-FXB001|VB-FXG001/)
  })

  test('another buyer’s order is refused without showing its details', async () => {
    const { page } = await signIn('buyer.a@example.com')
    await page.goto(suite.url + '/orders/VB-FXB001', { waitUntil: 'networkidle' })
    const body = await text(page.locator('main'))
    assert.match(body, /Sign in to see this order/); assert.doesNotMatch(body, /Indigo Hand-dyed Table Runner|buyer\.b@example\.com/)
  })

  test('a guest order needs its access key', async () => {
    for (const [query, allowed] of [['', false], ['?key=wrong-key', false], ['?key=fixture-guest-key', true]]) {
      const { page } = await open('/orders/VB-FXG001' + query)
      const body = await text(page.locator('main'))
      if (allowed) { assert.match(body, /VB-FXG001/); assert.match(body, /Shenandoah Basket Co\./) }
      else { assert.match(body, /Sign in to see this order/, query || 'no key'); assert.doesNotMatch(body, /Shenandoah Basket Co\./) }
    }
  })
})
