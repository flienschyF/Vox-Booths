// Local fixture + mocked Stripe.js only. VB_OFFLINE_BROWSER=1 blocks non-loopback browser requests.
import { after, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { hydrated, setupBrowserSuite } from '../support/browser.mjs'

process.env.VB_OFFLINE_BROWSER = '1'
const suite = await setupBrowserSuite()
if (suite.skip) throw new Error(`Required offline checkout browser validation could not run: ${suite.skip}`)
after(() => suite.close?.())
const bag = { items: [{ productId: 'prd_001', slug: 'tenmoku-glazed-tea-bowl', variant: null, personalization: null, quantity: 1, key: 'prd_001' }], delivery: {} }
const order = status => ({ id: 'VB-OFFLINE', totalCents: 3000, itemsCents: 2800, shippingCents: 200, taxCents: 0, email: 'buyer@example.test', vendorOrders: [], refunds: [], createdAt: '2026-11-09T00:00:00Z', payment: { status } })
const data = (status = 'requires_payment') => ({ order: order(status), accessKey: 'offline-access', payment: status === 'paid' ? { mode: 'none' } : { mode: 'stripe', clientSecret: 'offline-client-secret' } })
const fulfill = (route, status, value) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) })

async function prepare({ localBlocked = false, pickup = false } = {}) {
  suite.api.reset('busy')
  const { page, context, errors } = await suite.open(null)
  await context.addInitScript(({ initialBag, localBlocked }) => {
    if (localBlocked) Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError') } })
    for (const getStore of [() => localStorage, () => sessionStorage]) {
      try { const store = getStore(); if (!store.getItem('voxbazaar-bag-v2')) store.setItem('voxbazaar-bag-v2', JSON.stringify(initialBag)) } catch {}
    }
  }, { initialBag: bag, localBlocked })
  await context.addInitScript(() => {
    window.__paymentCalls = 0
    window.Stripe = () => ({
      elements: () => ({ create: () => ({ mount: element => { element.textContent = 'Offline payment form' }, on: (name, callback) => {
        if (name === 'ready' && !window.__loadFailure) queueMicrotask(callback)
        if (name === 'loaderror' && window.__loadFailure) queueMicrotask(() => callback({ error: { message: 'offline loading failure' } }))
      }, destroy() {} }) }),
      confirmPayment: async () => {
        window.__paymentCalls++
        if (window.__paymentCalls === 1) throw new Error('Offline confirmation failed. Retry payment.')
        await new Promise(resolve => { window.__releasePayment = resolve })
        return { paymentIntent: { status: 'processing' } }
      },
    })
  })
  await page.route('**/api/orders/VB-OFFLINE/payment', route => fulfill(route, 200, { data: data() }))
  if(pickup) await page.route('**/api/checkout/quote', async route => {
    const response = await fetch(suite.api.url+'/api/checkout/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:route.request().postData()})
    const value = await response.json()
    for(const shop of value.data.shops) shop.delivery='pickup'
    return fulfill(route,200,value)
  })
  await page.goto(suite.url + '/checkout', { waitUntil: 'networkidle' })
  await fill(page)
  return { page, context, errors }
}
async function fill(page) {
  await hydrated(page, 'form.vb-commerce-columns button[type=submit]')
  for (const [label, value] of [['Email', 'buyer@example.test'], ['Full name', 'Test Buyer'], ['Street address', '1 Test St'], ['City', 'Richmond'], ['ZIP', '23219']]) {
    const field=page.getByLabel(label,{exact:false}).first()
    if(await field.count()) await field.fill(value)
  }
  await page.locator('form.vb-commerce-columns select').selectOption('VA')
  await page.locator('form.vb-commerce-columns button[type=submit]').waitFor({ state: 'visible' })
  await page.waitForFunction(() => !document.querySelector('form.vb-commerce-columns button[type=submit]').disabled)
}

describe('checkout safety UI (offline browser)', { skip: suite.skip }, () => {
  test('HTTP LAN crypto capabilities allow cart rendering and fail checkout before a POST', async () => {
    const {page,context,errors}=await prepare();let posts=0
    await context.addInitScript(()=>{
      Object.defineProperty(window,'isSecureContext',{value:false,configurable:true})
      Object.defineProperty(window.crypto,'randomUUID',{value:undefined,configurable:true})
      Object.defineProperty(window.crypto,'subtle',{value:undefined,configurable:true})
      // Exercise fresh cart initialization instead of a previously persisted identifier.
      if(!sessionStorage.getItem('lan-cart-checked')) {
        localStorage.removeItem('voxbazaar-bag-v2');sessionStorage.removeItem('voxbazaar-bag-v2')
        sessionStorage.setItem('lan-cart-checked','1')
      }
    })
    await page.route('**/api/orders',route=>{posts++;return route.abort('failed')})
    await page.reload({waitUntil:'networkidle'})
    await page.getByText('Your bag is empty',{exact:true}).waitFor()
    assert.deepEqual(errors,[])
    // Seed a bag for the submit guard while preserving the LAN API capabilities.
    await page.evaluate(initial=>{localStorage.setItem('voxbazaar-bag-v2',JSON.stringify(initial));sessionStorage.setItem('voxbazaar-bag-v2',JSON.stringify(initial))},bag)
    await page.reload({waitUntil:'networkidle'});await fill(page)
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByText('Checkout requires HTTPS or http://localhost. Nothing was submitted.',{exact:true}).waitFor()
    assert.equal(posts,0);assert.deepEqual(errors,[])
  })
  test('rapid submits, lost response, retry and payment processing preserve the order', async () => {
    const { page, errors } = await prepare(), keys = []
    let release, paid = false
    await page.route('**/api/orders', async route => {
      keys.push(route.request().headers()['idempotency-key'])
      if (keys.length === 1) { await new Promise(resolve => { release = resolve }); return route.abort('failed') }
      return fulfill(route, 201, { data: data() })
    })
    await page.route(/\/api\/orders\/VB-OFFLINE(?:\?.*)?$/, route => fulfill(route, 200, { data: order(paid ? 'paid' : 'requires_payment') }))
    await page.evaluate(() => { const form = document.querySelector('form.vb-commerce-columns'); for (let i = 0; i < 10; i++) form.requestSubmit() })
    await page.getByRole('status').filter({ hasText: 'Reserving your order' }).waitFor()
    assert.equal(await page.getByLabel('Email').first().isDisabled(), true)
    assert.ok(await suite.until(() => !!release)); assert.equal(keys.length, 1)
    release()
    await page.getByRole('button', { name: 'Retry checkout', exact: true }).click()
    await page.getByRole('heading', { name: 'Payment', exact: true }).first().waitFor()
    const pay = page.getByRole('button', { name: 'Pay $30.00', exact: true })
    await pay.click()
    await page.getByText('Offline confirmation failed. Retry payment.', { exact: true }).waitFor()
    await pay.click()
    await page.getByRole('button', { name: /^Processing/, exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: /^Processing/, exact: true }).isDisabled(), true)
    await page.evaluate(() => window.__releasePayment())
    await page.getByRole('button', { name: 'Check payment status' }).waitFor()
    assert.equal(await page.getByText('Thank you, your order is in.', { exact: true }).count(), 0)
    paid = true; await page.getByRole('button', { name: 'Check payment status' }).click()
    await page.getByText('Thank you, your order is in.', { exact: true }).waitFor()
    assert.equal(keys.length, 2); assert.equal(keys[0], keys[1]); assert.match(keys[0], /^[a-f0-9-]{36}$/)
    assert.deepEqual(errors, [])
  })

  test('expired reservation requires an explicit restart before a fresh key is sent', async () => {
    const { page, errors } = await prepare(), keys = []
    await page.route('**/api/orders', route => {
      keys.push(route.request().headers()['idempotency-key'])
      return keys.length === 1
        ? fulfill(route, 409, { error: { code: 'CHECKOUT_EXPIRED', message: 'expired' } })
        : fulfill(route, 201, { data: data('paid') })
    })
    await page.route(/\/api\/orders\/VB-OFFLINE(?:\?.*)?$/, route => fulfill(route, 200, { data: order('paid') }))
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByRole('button', { name: 'Start a new checkout', exact: true }).click()
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByText('Thank you, your order is in.', { exact: true }).waitFor()
    assert.equal(keys.length, 2); assert.notEqual(keys[0], keys[1]); assert.deepEqual(errors, [])
  })

  for(const pickup of [false,true]) test(`last-stock lost response survives refresh (${pickup ? 'pickup' : 'shipping'}) and recovers the original intent`, async () => {
    const {page,errors}=await prepare({pickup}), keys=[], bodies=[]; let committed=false
    await page.route(/\/api\/orders(?:\?recover=1)?$/,route=>{
      keys.push(route.request().headers()['idempotency-key']); bodies.push(route.request().postDataJSON())
      if(!committed){committed=true;return route.abort('failed')}
      assert.equal(new URL(route.request().url()).searchParams.get('recover'),'1')
      return fulfill(route,201,{data:data('paid')})
    })
    await page.route('**/api/checkout/quote',route=>committed?fulfill(route,200,{data:{shops:[],errors:[{productId:'prd_001',message:'Sold out.'}],itemsCents:0,shippingCents:0,taxCents:0,totalCents:0,taxEstimated:false}}):route.fallback())
    await page.route(/\/api\/orders\/VB-OFFLINE(?:\?.*)?$/,route=>fulfill(route,200,{data:order('paid')}))
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByRole('button',{name:'Retry checkout',exact:true}).waitFor()
    await page.reload({waitUntil:'networkidle'})
    if(pickup) await page.getByLabel('My original checkout was pickup only',{exact:true}).check()
    await fill(page)
    await page.getByRole('button',{name:'Recover existing checkout',exact:true}).click()
    await page.getByText('Thank you, your order is in.',{exact:true}).waitFor()
    assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);assert.deepEqual(bodies[0],bodies[1]);assert.deepEqual(errors,[])
  })
  test('reloading after a lost response reuses the persisted key', async () => {
    const { page } = await prepare(), keys = []
    await page.route('**/api/orders', route => { keys.push(route.request().headers()['idempotency-key']); return route.abort('failed') })
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByRole('button', { name: 'Retry checkout', exact: true }).waitFor()
    await page.reload({ waitUntil: 'networkidle' }); await fill(page)
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByRole('button', { name: 'Retry checkout', exact: true }).waitFor()
    assert.equal(keys.length, 2); assert.equal(keys[0], keys[1])
  })

  test('a failed order never displays paid confirmation', async () => {
    const { page } = await prepare()
    const failed = order('failed'); failed.payment.stockReleasedAt = '2026-11-09T01:00:00Z'
    await page.route(/\/api\/orders\/VB-OFFLINE(?:\?.*)?$/, route => fulfill(route, 200, { data: failed }))
    await page.goto(suite.url + '/orders/VB-OFFLINE?placed=1&key=offline-access')
    await page.getByText('This checkout is no longer active. Check your order before starting another checkout.', { exact: true }).waitFor()
    assert.equal(await page.getByText('Thank you, your order is in.', { exact: true }).count(), 0)
    assert.equal(await page.getByText('Total paid', { exact: true }).count(), 0)
    assert.equal(await page.getByText('Order total', { exact: true }).count(), 1)
  })

  test('refreshing the payment screen resumes only the existing order and never persists its secret', async () => {
    const { page, errors } = await prepare(); let creates = 0, resumes = 0
    await page.route('**/api/orders', route => { creates++; return fulfill(route, 201, { data: data() }) })
    await page.route(/\/api\/orders\/VB-OFFLINE(?:\?.*)?$/, route => fulfill(route, 200, { data: order('requires_payment') }))
    await page.route('**/api/orders/VB-OFFLINE/payment', route => {
      resumes++; assert.equal(route.request().method(), 'POST'); assert.equal(route.request().postDataJSON().key, 'offline-access')
      return fulfill(route, 200, { data: data() })
    })
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByRole('button', { name: 'Pay $30.00', exact: true }).waitFor()
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Pay $30.00', exact: true }).waitFor()
    assert.equal(creates, 1); assert.equal(resumes, 2)
    assert.ok(new URL(page.url()).pathname.endsWith('/orders/VB-OFFLINE'))
    const storage = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }))
    assert.ok(!storage.includes('offline-client-secret')); assert.deepEqual(errors, [])
  })

  test('session fallback preserves bag and retry key across reload with localStorage blocked', async () => {
    const { page, context, errors } = await prepare(), keys = []
    await page.route('**/api/orders', route => { keys.push(route.request().headers()['idempotency-key']); return route.abort('failed') })
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByRole('button', { name: 'Retry checkout', exact: true }).waitFor()
    await context.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError') } }))
    await page.reload({ waitUntil: 'networkidle' }); await fill(page)
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByRole('button', { name: 'Retry checkout', exact: true }).waitFor()
    assert.equal(keys.length, 2); assert.equal(keys[0], keys[1]); assert.deepEqual(errors, [])
  })

  test('session-only tabs cannot independently originate duplicate checkout keys', async () => {
    let creates = 0
    for (let i = 0; i < 2; i++) {
      const { page } = await prepare({ localBlocked: true })
      await page.route('**/api/orders', route => { creates++; return fulfill(route, 201, { data: data() }) })
      await page.locator('form.vb-commerce-columns button[type=submit]').click()
      await page.getByText('Your browser could not save checkout retry information. Enable site storage and try again.', { exact: true }).waitFor()
    }
    assert.equal(creates, 0)
  })

  test('when all storage is blocked checkout explains the problem without a POST', async () => {
    const { page } = await prepare(); let creates = 0
    await page.route('**/api/orders', route => { creates++; return fulfill(route, 201, { data: data() }) })
    await page.evaluate(() => {
      for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('Blocked', 'SecurityError') } })
    })
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByText('Your browser could not save checkout retry information. Enable site storage and try again.', { exact: true }).waitFor()
    assert.equal(creates, 0)
  })

  for (const status of ['paid', 'failed']) test(`reconciliation overrides ${status} and hides payment/expiry actions`, async () => {
    const { page } = await prepare(), review = order(status); review.payment.reconciliationRequired = true
    await page.route(/\/api\/orders\/VB-OFFLINE(?:\?.*)?$/, route => fulfill(route, 200, { data: review }))
    await page.goto(suite.url + '/orders/VB-OFFLINE?placed=1&key=offline-access')
    await page.getByText('This checkout needs a payment review. Please contact VoxBooths support before starting another order.', { exact: true }).waitFor()
    assert.equal(await page.getByText('Thank you, your order is in.', { exact: true }).count(), 0)
    assert.equal(await page.getByText('This checkout is no longer active. Check your order before starting another checkout.', { exact: true }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Resume payment' }).count(), 0)
    assert.equal(await page.getByText('Total paid', { exact: true }).count(), 0)
  })

  test('an order already processing never opens another confirmation form after refresh', async () => {
    const { page } = await prepare(); let creates = 0
    await page.route(/\/api\/orders\/VB-OFFLINE(?:\?.*)?$/, route => fulfill(route, 200, { data: order('requires_payment') }))
    await page.route('**/api/orders/VB-OFFLINE/payment', route => fulfill(route, 200, { data: { ...data(), payment: { mode: 'stripe', status: 'processing' } } }))
    await page.route('**/api/orders', route => { creates++; return route.abort() })
    await page.goto(suite.url + '/orders/VB-OFFLINE?placed=1&pay=1&key=offline-access', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Check payment status' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Pay $30.00', exact: true }).count(), 0)
    assert.equal(creates, 0)
  })

  test('payment-element loading failure retries the same payment without another order', async () => {
    const { page, errors } = await prepare(); let creates = 0
    await page.route('**/api/orders', route => { creates++; return fulfill(route, 201, { data: data() }) })
    await page.route(/\/api\/orders\/VB-OFFLINE(?:\?.*)?$/, route => fulfill(route, 200, { data: order('requires_payment') }))
    await page.evaluate(() => { window.__loadFailure = true })
    await page.locator('form.vb-commerce-columns button[type=submit]').click()
    await page.getByText('Could not load the secure payment form. Retry loading payment.', { exact: true }).waitFor()
    await page.evaluate(() => { window.__loadFailure = false })
    await page.getByRole('button', { name: 'Retry loading payment', exact: true }).click()
    await page.getByRole('button', { name: 'Pay $30.00', exact: true }).waitFor()
    assert.equal(creates, 1); assert.deepEqual(errors, [])
  })
})
