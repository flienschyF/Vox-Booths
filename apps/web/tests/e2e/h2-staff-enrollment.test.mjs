// MOCK-BACKED browser tests for the staff MFA enrollment page (/staff-setup). The fixture follows routes/mfa.ts; it does not
// replace the PostgreSQL 17.11 acceptance run against staff_mfa_begin / staff_mfa_confirm.
// Optional: set VB_E2E_SCREENSHOT_DIR to save phone, tablet and desktop screenshots of each step.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { hydrated, setupBrowserSuite, text } from '../support/browser.mjs'
import { ENROLLMENT_FIXTURE as E } from '../support/fixture-api/server.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open } = suite
const SHOTS = process.env.VB_E2E_SCREENSHOT_DIR
const groupedKey = E.secret.match(/.{1,4}/g).join(' ')

async function start(options) {
  const opened = await open('/staff-setup', options)
  await hydrated(opened.page, 'form button[type=submit]')
  return opened
}
async function submitToken(page, token = E.token) {
  await page.fill('#enrollment-token-input', token); await page.click('form button[type=submit]')
}
const submitCode = async (page, code) => { await page.fill('#enrollment-code', code); await page.click('form button[type=submit]') }

describe('staff MFA enrollment page (mock-backed)', { skip: suite.skip }, () => {
  beforeEach(() => api.reset('seed'))

  test('token, QR code and manual key, code, done: nothing secret in the URL, storage, console or other origins', async () => {
    const { page } = await start()
    const consoleLines = [], requested = []
    page.on('console', (m) => consoleLines.push(m.text())); page.on('request', (r) => requested.push(r.url()))
    await submitToken(page)
    await page.waitForSelector('[data-testid=enrollment-qr]')
    assert.equal(await text(page.locator('[data-testid=enrollment-key]')), groupedKey)
    assert.match(await text(page.locator('main')), /shown only once/)
    await submitCode(page, E.code)
    await page.waitForSelector('text=Your authenticator is set up')

    assert.deepEqual(api.requests((r) => r.path === '/api/admin/mfa/begin').map((r) => [r.body, r.query]), [[{ token: E.token }, {}]])
    assert.deepEqual(api.requests((r) => r.path === '/api/admin/mfa/confirm').map((r) => [r.body, r.query]), [[{ token: E.token, code: E.code }, {}]])
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
    const html = await page.content()
    for (const secret of [E.token, E.secret]) {
      assert.ok(!page.url().includes(secret), 'not in the URL'); assert.ok(!storage.includes(secret), 'not in storage')
      assert.ok(!consoleLines.some((l) => l.includes(secret)), 'not in the console'); assert.ok(!html.includes(secret), 'gone from the page when finished')
    }
    const origin = new URL(suite.url).origin
    assert.deepEqual(requested.filter((u) => new URL(u).origin !== origin), [], 'no request leaves the site (no QR service)')
    assert.ok(!requested.some((u) => u.includes(E.secret) || u.includes(E.token)), 'no request URL carries a secret')
    assert.equal(await page.getAttribute('main a.vbx-btn', 'href'), '/login')
  })

  test('an invalid token stays on the first step with a clear message', async () => {
    const { page } = await start()
    await submitToken(page, 'not-the-right-token')
    await page.waitForSelector('main [role=alert]')
    assert.match(await text(page.locator('main [role=alert]')), /invalid, expired or already used/)
    assert.equal(await page.locator('[data-testid=enrollment-qr]').count(), 0)
  })

  test('a token that was already used cannot show the key again', async () => {
    const first = await start(); await submitToken(first.page); await first.page.waitForSelector('[data-testid=enrollment-qr]')
    const second = await start(); await submitToken(second.page)
    await second.page.waitForSelector('main [role=alert]')
    assert.equal(await second.page.locator('[data-testid=enrollment-qr]').count(), 0)
  })

  test('the code field takes digits only and enables Finish at 6 digits', async () => {
    const { page } = await start(); await submitToken(page); await page.waitForSelector('#enrollment-code')
    assert.equal(await page.isDisabled('form button[type=submit]'), true)
    await page.fill('#enrollment-code', '12a34'); assert.equal(await page.inputValue('#enrollment-code'), '1234')
    assert.equal(await page.isDisabled('form button[type=submit]'), true)
    await page.fill('#enrollment-code', '123456789'); assert.equal(await page.inputValue('#enrollment-code'), '123456')
    assert.equal(await page.isDisabled('form button[type=submit]'), false)
  })

  test('a wrong code shows the field error; the 6th wrong code shows the rate-limit message', async () => {
    const { page } = await start(); await submitToken(page); await page.waitForSelector('#enrollment-code')
    for (let i = 0; i < 5; i++) {
      await submitCode(page, '000000')
      await page.waitForSelector('#enrollment-code-error')
      assert.match(await text(page.locator('#enrollment-code-error')), /not valid/)
      assert.equal(await page.getAttribute('#enrollment-code', 'aria-invalid'), 'true')
      await page.fill('#enrollment-code', '')
    }
    await submitCode(page, '000000')
    await page.waitForSelector('main p[role=alert]:has-text("Too many attempts")')
    assert.equal(await page.locator('[data-testid=enrollment-qr]').count(), 1, 'the key stays visible so the user can retry later')
  })

  test('reloading discards the token and the key', async () => {
    const { page } = await start(); await submitToken(page); await page.waitForSelector('[data-testid=enrollment-qr]')
    await page.reload({ waitUntil: 'networkidle' }); await hydrated(page, 'form button[type=submit]')
    assert.equal(await page.inputValue('#enrollment-token-input'), '')
    assert.ok(!(await page.content()).includes(E.secret))
  })

  test('screenshots: every step fits phone, tablet and desktop widths', { skip: !SHOTS && 'set VB_E2E_SCREENSHOT_DIR to save screenshots' }, async () => {
    mkdirSync(SHOTS, { recursive: true })
    const fits = async (page, name, width) => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `${name}: no horizontal page scroll`)
      const box = await page.locator('main section').boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `${name}: the card fits`)
    }
    for (const [name, width, height] of [['phone', 390, 844], ['tablet', 768, 1024], ['desktop', 1440, 900]]) {
      api.reset('seed')
      const { page } = await start({ width, height })
      await page.fill('#enrollment-token-input', E.token)
      await page.screenshot({ path: join(SHOTS, `staff-setup-1-token-${name}.png`), fullPage: true }); await fits(page, `${name} step 1`, width)
      await page.click('form button[type=submit]'); await page.waitForSelector('[data-testid=enrollment-qr]')
      await page.fill('#enrollment-code', E.code)
      await page.screenshot({ path: join(SHOTS, `staff-setup-2-scan-${name}.png`), fullPage: true }); await fits(page, `${name} step 2`, width)
      await page.click('form button[type=submit]'); await page.waitForSelector('text=Your authenticator is set up')
      await page.screenshot({ path: join(SHOTS, `staff-setup-3-done-${name}.png`), fullPage: true }); await fits(page, `${name} step 3`, width)
    }
  })
})
