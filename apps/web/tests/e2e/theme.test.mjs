// MOCK-BACKED browser tests for dark mode: the Light / Dark / System toggle, persistence across reloads,
// following prefers-color-scheme, no flash of the wrong theme, and no console or hydration errors.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { hydrated, setupBrowserSuite } from '../support/browser.mjs'
import { FIXTURE_PASSWORD } from '../support/fixture-api/server.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open, until, url } = suite
const isDark = (page) => page.evaluate(() => document.documentElement.classList.contains('dark'))
const bodyBg = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)

/** Console errors and page errors, including React hydration warnings. */
function watch(page) {
  const errors = []
  // Failed network requests (blocked web fonts offline, the 401 of the signed-out session check) are not page errors.
  page.on('console', (m) => { if ((m.type() === 'error' && !/^Failed to load resource/.test(m.text())) || /hydrat/i.test(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}

describe('dark mode (mock-backed)', { skip: suite.skip }, () => {
  beforeEach(() => api.reset('busy'))

  test('phone menu: choose Dark, reload keeps dark, no console or hydration errors', async () => {
    const { page, context } = await open(null, { width: 390, height: 844 })
    const errors = watch(page)
    await page.goto(url + '/', { waitUntil: 'networkidle' })
    assert.equal(await isDark(page), false, 'light by default (system is light)')
    const lightBg = await bodyBg(page)
    await hydrated(page, 'header button[aria-label="Open menu"]')
    await page.click('header button[aria-label="Open menu"]')
    const dark = page.locator('[role=dialog] [role=group][aria-label="Theme"] button[data-theme-choice="dark"]')
    await dark.click()
    assert.ok(await until(() => isDark(page)), 'dark class applied')
    assert.equal(await dark.getAttribute('aria-pressed'), 'true')
    assert.notEqual(await bodyBg(page), lightBg, 'page background changed')
    assert.equal(await page.evaluate(() => localStorage.getItem('voxbazaar-theme')), 'dark')
    await page.reload({ waitUntil: 'networkidle' })
    assert.equal(await isDark(page), true, 'dark after reload')
    assert.deepEqual(errors, [])
    await context.close()
  })

  test('the stored theme is applied before first paint (no flash of the wrong theme)', async () => {
    const { page } = await open(null, { width: 1280, height: 800 })
    await page.addInitScript(() => localStorage.setItem('voxbazaar-theme', 'dark'))
    // Record the <html> class and body background at the first point the body exists, before any React code runs.
    await page.addInitScript(() => {
      new MutationObserver((_, obs) => { if (document.body) { window.__firstPaint = { dark: document.documentElement.classList.contains('dark') }; obs.disconnect() } })
        .observe(document, { childList: true, subtree: true })
    })
    await page.goto(url + '/products', { waitUntil: 'commit' })
    await page.waitForLoadState('domcontentloaded')
    assert.deepEqual(await page.evaluate(() => window.__firstPaint), { dark: true })
  })

  test('System follows prefers-color-scheme, live', async () => {
    const { page } = await open(null, { width: 1280, height: 800 })
    const errors = watch(page)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(url + '/', { waitUntil: 'networkidle' })
    assert.equal(await isDark(page), true, 'system dark')
    await page.emulateMedia({ colorScheme: 'light' })
    assert.ok(await until(async () => !(await isDark(page))), 'follows the change to light')
    await page.emulateMedia({ colorScheme: 'dark' })
    assert.ok(await until(() => isDark(page)), 'and back to dark')
    assert.deepEqual(errors, [])
  })

  test('Light overrides a dark system setting; the account menu offers the toggle to signed-in buyers', async () => {
    const { page } = await open('/login', { width: 1280, height: 800 })
    await hydrated(page, 'form button[type=submit]')
    await page.fill('#login-email', 'buyer.a@example.com'); await page.fill('#login-password', FIXTURE_PASSWORD)
    await page.click('form button[type=submit]:has-text("Sign in")')
    await until(() => !new URL(page.url()).pathname.startsWith('/login'), 8000)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(url + '/', { waitUntil: 'networkidle' })
    assert.equal(await isDark(page), true)
    await page.click('header button[aria-haspopup=menu]')
    const light = page.locator('[role=menu] [role=menuitemradio][data-theme-choice="light"]')
    await light.click()
    assert.ok(await until(async () => !(await isDark(page))), 'light despite the dark system setting')
    assert.equal(await light.getAttribute('aria-checked'), 'true')
    await page.reload({ waitUntil: 'networkidle' })
    assert.equal(await isDark(page), false, 'still light after reload')
    // Back to System: follows the (dark) system again and stores nothing.
    await page.click('header button[aria-haspopup=menu]')
    await page.click('[role=menu] [role=menuitemradio][data-theme-choice="system"]')
    assert.ok(await until(() => isDark(page)))
    assert.equal(await page.evaluate(() => localStorage.getItem('voxbazaar-theme')), null)
  })

  test('My Shop Dashboard and Marketplace Admin stay light (not converted yet)', async () => {
    for (const [role, path] of [['seller', '/studio'], ['admin', '/admin']]) {
      api.setRole(role)
      const { page, context } = await open(null, { width: 1280, height: 800 })
      await context.addInitScript(() => localStorage.setItem('voxbazaar-theme', 'dark'))
      await page.goto(url + path, { waitUntil: 'networkidle' })
      assert.equal(new URL(page.url()).pathname, path)
      assert.equal(await isDark(page), true, 'the dark class is set')
      assert.ok(await page.locator('.vb-force-light').count(), path + ' carries .vb-force-light')
      assert.equal(await bodyBg(page), 'rgb(244, 244, 244)', path + ': body keeps the light canvas')
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'light')
      await context.close()
    }
  })

  test('photos are not inverted and the hero fade ends in the dark surface', async () => {
    const { page } = await open(null, { width: 1440, height: 900 })
    await page.addInitScript(() => localStorage.setItem('voxbazaar-theme', 'dark'))
    await page.goto(url + '/', { waitUntil: 'networkidle' })
    const filters = await page.evaluate(() => [...document.querySelectorAll('img')].map((i) => getComputedStyle(i).filter).filter((f) => f !== 'none'))
    assert.deepEqual(filters, [], 'no filter on any image')
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-cream').trim().toUpperCase()), '#1D1913')
  })
})
