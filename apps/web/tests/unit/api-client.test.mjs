// Unit tests for the API client's session handling (src/api/client.js, src/api/http.js). No browser, no network:
// fetch is replaced with a scripted fake. Mirrors the API's rule that refresh tokens are single-use.
import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'

const { request, refreshSession, tokenStore, ApiError, beginAuthentication, acceptAuthentication, logoutSession } = await import('../../src/api/client.js')
const { httpApi } = await import('../../src/api/http.js')
const { createCheckoutSubmission } = await import('../../src/lib/checkoutSubmission.ts')

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const realFetch = globalThis.fetch, realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
let calls
/** Fake API: refresh takes a moment and rotates the token; protected calls need the current token. */
function fakeApi({ refreshOk = true } = {}) {
  let token = 'token-1'
  calls = { refresh: 0, paths: [] }
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url, 'http://localhost').pathname // the client calls same-site paths, as in the browser
    calls.paths.push(`${init.method} ${path}`)
    if (path === '/api/auth/refresh') {
      calls.refresh++; await sleep(20)
      if (!refreshOk) return json(401, { error: { code: 'UNAUTHENTICATED', message: 'Session expired' } })
      token = `token-${calls.refresh + 1}`
      return json(200, { data: { accessToken: token, user: { id: 'u1' } } })
    }
    if (path === '/api/auth/login') return json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } })
    return init.headers?.Authorization === `Bearer ${token}` ? json(200, { data: { path }, meta: {} }) : json(401, { error: { code: 'UNAUTHENTICATED', message: 'Please sign in to continue.' } })
  }
}
beforeEach(() => acceptAuthentication({ accessToken: 'expired-token' }, beginAuthentication()))
afterEach(() => { globalThis.fetch = realFetch; if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator) })

describe('session refresh (unit)', () => {
  test('requests that hit 401 together share one refresh, then both retry with the new token', async () => {
    fakeApi()
    const [a, b] = await Promise.all([request('GET', '/api/seller/orders'), request('GET', '/api/seller/products')])
    assert.deepEqual([a.data.path, b.data.path], ['/api/seller/orders', '/api/seller/products'])
    assert.equal(calls.refresh, 1)
    assert.equal(tokenStore.get(), 'token-2')
  })

  test('a failed refresh signs the user out once and surfaces the 401', async () => {
    fakeApi({ refreshOk: false })
    let lost = 0; const off = tokenStore.onAuthLost(() => lost++)
    await assert.rejects(request('GET', '/api/orders'), (e) => e instanceof ApiError && e.status === 401 && e.code === 'UNAUTHENTICATED')
    off()
    assert.equal(lost, 1); assert.equal(tokenStore.get(), null); assert.equal(calls.refresh, 1)
  })

  test('refreshes are serialized across tabs with the Web Locks API', async () => {
    fakeApi()
    const names = []
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: (name, fn) => { names.push(name); return fn() } } } })
    assert.equal(await refreshSession(), true)
    assert.deepEqual(names, ['voxbazaar-auth-refresh'])
  })

  test('without Web Locks the refresh still runs (older browsers)', async () => {
    fakeApi()
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
    assert.equal(await refreshSession(), true); assert.equal(calls.refresh, 1)
  })

  test('session restore shares the refresh with a request retrying at the same time', async () => {
    fakeApi()
    const [user, retried] = await Promise.all([httpApi.auth.restore(), request('GET', '/api/seller/dashboard')])
    assert.equal(calls.refresh, 1, 'one refresh for both')
    assert.equal(user.path, '/api/auth/me'); assert.equal(retried.data.path, '/api/seller/dashboard')
  })

  test('session restore returns no user when there is no session', async () => {
    fakeApi({ refreshOk: false })
    assert.equal(await httpApi.auth.restore(), null)
    assert.ok(!calls.paths.includes('GET /api/auth/me'), 'no /me call without a session')
  })

  test('a wrong password does not trigger a refresh', async () => {
    fakeApi()
    await assert.rejects(httpApi.auth.login({ email: 'a@example.com', password: 'x' }), (e) => e.status === 401 && e.code === 'INVALID_CREDENTIALS')
    assert.equal(calls.refresh, 0)
  })
})

describe('error envelope (unit)', () => {
  test('recovery mode survives authentication refresh with the original key and body', async () => {
    const posts=[], body={items:[{productId:'p1',quantity:1}]}, key=crypto.randomUUID()
    globalThis.fetch=async(url,init)=>{
      const u=new URL(url,'http://localhost')
      if(u.pathname==='/api/auth/refresh')return json(200,{data:{accessToken:'fixture-token'}})
      posts.push({url:u,init})
      return posts.length===1?json(401,{error:{code:'UNAUTHENTICATED'}}):json(201,{data:{order:{id:'existing'}}})
    }
    await httpApi.orders.create(body,key,true)
    assert.equal(posts.length,2)
    for(const {url,init} of posts){assert.equal(url.searchParams.get('recover'),'1');assert.equal(init.headers['Idempotency-Key'],key);assert.equal(init.body,JSON.stringify(body))}
  })
  test('a lost POST response retries the same wire key and recovers one simulated order', async () => {
    tokenStore.set(null)
    const keys = [], orders = new Map(), entries = new Map()
    let loseResponse = true
    globalThis.fetch = async (url, init) => {
      assert.equal(new URL(url).pathname, '/api/orders')
      const key = init.headers['Idempotency-Key']; keys.push(key)
      if (!orders.has(key)) orders.set(key, { order: { id: 'VB-TEST', payment: { status: 'paid' } }, accessKey: 'fixture-access', payment: { mode: 'none' } })
      if (loseResponse) { loseResponse = false; throw new TypeError('response lost after commit') }
      return json(201, { data: orders.get(key) })
    }
    const controller = createCheckoutSubmission({ create: httpApi.orders.create, storage: () => ({ getItem: k => entries.get(k), setItem: (k,v) => entries.set(k,v), removeItem: k => entries.delete(k) }) })
    const body = { items: [{ productId: 'p1', quantity: 1 }] }
    await assert.rejects(controller.submit(body, 'fixture'), e => e.code === 'NETWORK_ERROR')
    const replayed = await Promise.all(Array.from({ length: 10 }, () => controller.submit(body, 'fixture')))
    assert.equal(keys.length, 2); assert.equal(keys[0], keys[1]); assert.equal(orders.size, 1)
    assert.ok(replayed.every(r => r.order.id === 'VB-TEST'))
  })
  test('order creation preserves Idempotency-Key, body and response through a 401 refresh', async () => {
    const posts = [], data = { order: { id: 'VB-TEST' }, accessKey: 'fixture-access', payment: { mode: 'none' } }
    const key = crypto.randomUUID(), body = { items: [{ productId: 'p1', quantity: 1 }] }
    globalThis.fetch = async (url, init) => {
      if (new URL(url, 'http://localhost').pathname === '/api/auth/refresh') return json(200, { data: { accessToken: 'new-token' } })
      posts.push(init)
      return posts.length === 1 ? json(401, { error: { code: 'UNAUTHENTICATED' } }) : json(201, { data })
    }
    assert.deepEqual(await httpApi.orders.create(body, key), data)
    assert.equal(posts.length, 2)
    for (const post of posts) { assert.equal(post.headers['Idempotency-Key'], key); assert.equal(post.body, JSON.stringify(body)) }
    assert.equal(posts[1].headers.Authorization, 'Bearer new-token')
    assert.equal(posts[0].signal, posts[1].signal)
  })
  test('API errors keep their status, code, message and field details', async () => {
    tokenStore.set(null)
    globalThis.fetch = async () => json(422, { error: { code: 'VALIDATION_ERROR', message: 'Please check the highlighted fields.', details: [{ field: 'updatedAt', message: 'Reload the listing, then save again.' }] } })
    await assert.rejects(request('PUT', '/api/seller/products/p1', { body: {} }), (e) => e.status === 422 && e.code === 'VALIDATION_ERROR' && e.details[0].field === 'updatedAt')
  })
  test('a network failure becomes NETWORK_ERROR with a plain message', async () => {
    globalThis.fetch = async () => { throw new TypeError('fetch failed') }
    await assert.rejects(request('GET', '/api/home', { auth: false }), (e) => e.status === 0 && e.code === 'NETWORK_ERROR' && /could not reach VoxBazaar/.test(e.message))
  })
})


describe('logout generation fencing (unit)', () => {
  test('a late successful refresh cannot overwrite local sign-out even when abort is ignored', async () => {
    let release, arrived
    const held = new Promise(r => { release = r }), requested = new Promise(r => { arrived = r })
    globalThis.fetch = async url => {
      if (String(url).endsWith('/refresh')) { arrived(); await held; return json(200, { data: { accessToken: 'late-spent-session' } }) }
      if (String(url).endsWith('/logout')) return json(200, { data: { signedOut: true } })
      throw new Error('Unexpected fixture request')
    }
    const pending = refreshSession(); await requested
    const logout = logoutSession(); release(); await logout
    assert.equal(await pending, false); assert.equal(tokenStore.get(), null)
  })
  test('sign-out supersedes an earlier login response', async () => {
    const ticket = beginAuthentication()
    globalThis.fetch = async () => json(200, { data: { signedOut: true } })
    await logoutSession()
    assert.throws(() => acceptAuthentication({ accessToken: 'stale-login' }, ticket), e => e.code === 'STALE_AUTH_RESULT')
    assert.equal(tokenStore.get(), null)
  })
  test('failed logout stays locally fenced and surfaces a retryable network error', async () => {
    let requests = 0
    globalThis.fetch = async () => { requests++; throw new TypeError('synthetic offline') }
    await assert.rejects(logoutSession(), e => e instanceof ApiError && e.code === 'NETWORK_ERROR' && e.status === 0)
    assert.equal(tokenStore.get(), null); assert.equal(await refreshSession(), false); assert.equal(requests, 1)
  })
})