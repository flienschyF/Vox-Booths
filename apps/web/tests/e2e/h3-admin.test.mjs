// MOCK-BACKED browser tests for the H3 Marketplace Admin flows: one-time enrollment tokens, the staff Reason field,
// promotion conflicts named by details[].reason, stale verification digests and already-verified details.
// The fixture models the API contract (routes/admin.ts, routes/seller.ts on feature/h3-*); it does not replace the
// PostgreSQL 17.11 acceptance run against review_shop / create_staff_user / set_staff_role / submit_verification.
// Optional: set VB_E2E_SCREENSHOT_DIR to save phone/tablet/desktop screenshots of the staff form and the token dialog.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { hydrated, setupBrowserSuite, text } from '../support/browser.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open, until } = suite
const SHOTS = process.env.VB_E2E_SCREENSHOT_DIR
const lastBody = (method, path) => api.requests((r) => r.method === method && r.path === path).at(-1)?.body
const dialog = (page) => page.locator('[role=alertdialog]')

async function openAddStaff(width = 1440, height = 900) {
  api.setRole('admin')
  const opened = await open('/admin/users', { width, height })
  await hydrated(opened.page, 'main button.vb-button'); await opened.page.click('button:has-text("Add staff")'); await opened.page.waitForSelector('[role=alertdialog]')
  return opened
}
async function fillStaff(page, { email = 'new.staff@example.com', reason = 'Joins the support team for launch' } = {}) {
  const d = dialog(page)
  await d.getByLabel('Email').fill(email); await d.getByLabel('Full name').fill('Nova Staff'); await d.getByLabel('Temporary password').fill('Launch2026x')
  if (reason !== null) await page.fill('#add-staff-reason', reason)
}
const submitDialog = (page) => dialog(page).locator('button.vb-button').click()

describe('H3 Marketplace Admin flows (mock-backed)', { skip: suite.skip }, () => {
  beforeEach(() => api.reset('busy'))

  test('the enrollment token is shown once, copies, and is gone after closing (never in storage, URL or console)', async () => {
    const { page, context } = await openAddStaff()
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: suite.url })
    const consoleLines = []; page.on('console', (m) => consoleLines.push(m.text()))
    await fillStaff(page); await submitDialog(page)
    await page.waitForSelector('#enrollment-token')
    const token = await page.inputValue('#enrollment-token')
    assert.match(token, /^fixture-enrollment-token-1-/)
    assert.equal(lastBody('POST', '/api/admin/staff').reason, 'Joins the support team for launch')
    assert.match(await text(dialog(page)), /This token is shown only once\./)
    assert.match(await text(dialog(page)), /Valid 72 hours, single use\. Hand it over privately\./)
    assert.deepEqual((await dialog(page).locator('button').allTextContents()).map((s) => s.trim()), ['Copy', 'I’ve saved it'], 'one way out, no Cancel')
    await dialog(page).locator('button:has-text("Copy")').click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), token)
    assert.match(await text(dialog(page).locator('p[role=status]')), /^Copied\./)
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
    assert.ok(!storage.includes(token), 'token must not be stored'); assert.ok(!page.url().includes(token), 'token must not be in the URL')
    await dialog(page).locator('button:has-text("I’ve saved it")').click()
    await page.waitForSelector('#enrollment-token', { state: 'detached' })
    assert.ok(!(await page.content()).includes(token), 'closing discards the token')
    assert.ok(!consoleLines.some((l) => l.includes(token)), 'token must not reach the console')
    // Opening the form again starts empty: the token is not shown a second time.
    await page.click('button:has-text("Add staff")'); await page.waitForSelector('[role=alertdialog]')
    assert.equal(await page.locator('#enrollment-token').count(), 0)
  })

  test('Esc and a backdrop click close the token dialog the same way: the token is discarded', async () => {
    for (const [how, close] of [['Esc', (page) => page.keyboard.press('Escape')], ['backdrop', (page) => page.mouse.click(5, 5)]]) {
      api.reset('busy')
      const { page } = await openAddStaff()
      await fillStaff(page, { email: `new.${how.toLowerCase()}@example.com` }); await submitDialog(page); await page.waitForSelector('#enrollment-token')
      const token = await page.inputValue('#enrollment-token')
      await close(page)
      await page.waitForSelector('#enrollment-token', { state: 'detached' })
      assert.equal(await page.locator('[role=alertdialog]').count(), 0, `${how} closes the dialog`)
      assert.ok(!(await page.content()).includes(token), `${how} discards the token`)
    }
  })

  test('the staff form without a reason shows the field error and sends nothing', async () => {
    const { page } = await openAddStaff()
    await fillStaff(page, { reason: null }); api.clearRequests(); await submitDialog(page)
    await page.waitForSelector('#add-staff-reason-error')
    assert.match(await text(page.locator('#add-staff-reason-error')), /between 5 and 500 characters/)
    assert.equal(await page.getAttribute('#add-staff-reason', 'aria-invalid'), 'true')
    assert.equal(api.requests((r) => r.method === 'POST' && r.path === '/api/admin/staff').length, 0)
  })

  test('promotion conflicts show the message for details[].reason', async () => {
    // Add staff with an existing account → IS_SELLER.
    const { page } = await openAddStaff()
    api.conflictNext('IS_SELLER'); await fillStaff(page, { email: 'buyer.a@example.com' }); await submitDialog(page)
    await page.waitForSelector('[role=alertdialog] .vb-form-error')
    assert.match(await text(dialog(page).locator('.vb-form-error')), /Seller accounts cannot be staff/)
    // Role change in the users table → LAST_SUPER_ADMIN.
    api.setRole('admin'); const users = await open('/admin/users')
    await hydrated(users.page, 'select[aria-label="Staff role for moderator@example.com"]')
    await users.page.selectOption('select[aria-label="Staff role for moderator@example.com"]', 'support'); await users.page.waitForSelector('[role=alertdialog]')
    await users.page.fill('#admin-user-change-reason', 'Rebalancing the moderation team'); api.conflictNext('LAST_SUPER_ADMIN')
    await submitDialog(users.page); await users.page.waitForSelector('[role=alertdialog] .vb-form-error')
    assert.match(await text(dialog(users.page).locator('.vb-form-error')), /Keep at least one active Super Admin/)
    assert.deepEqual(lastBody('PATCH', '/api/admin/users/usr_fx_mod'), { staffRole: 'support', reason: 'Rebalancing the moderation team' })
  })

  test('approving with a stale digest shows the reload message, reloads, and the retry sends the new digest', async () => {
    api.setRole('admin'); const { page } = await open('/admin/sellers')
    await page.locator('button:has-text("Review"):has-text("Green Mountain Woodshop")').first().click(); await page.waitForSelector('[role=dialog]')
    const seen = api.digestOf('shp_greenmtn')
    await page.click('[role=dialog] button:has-text("Approve")'); await page.waitForSelector('[role=alertdialog]')
    api.changeVerification('shp_greenmtn'); const reads = api.requests((r) => r.method === 'GET' && r.path === '/api/admin/sellers').length
    await page.click('[role=alertdialog] button.vbx-btn')
    assert.ok(await until(async () => /The seller’s details changed\. Reload and review again\./.test(await text(page.locator('main p[role=status]')))), 'stale message shown')
    assert.equal(api.requests((r) => r.method === 'PATCH' && r.path === '/api/admin/sellers/shp_greenmtn').at(-1).body.verificationDigest, seen)
    assert.ok(await until(() => api.requests((r) => r.method === 'GET' && r.path === '/api/admin/sellers').length > reads), 'list reloaded')
    await page.waitForSelector('[role=alertdialog]', { state: 'detached' })
    await page.click('[role=dialog] button:has-text("Approve")'); await page.waitForSelector('[role=alertdialog]'); await page.click('[role=alertdialog] button.vbx-btn')
    assert.ok(await until(async () => /Green Mountain Woodshop/.test(await text(page.locator('main p[role=status]')))), 'approved after reload')
    assert.equal(lastBody('PATCH', '/api/admin/sellers/shp_greenmtn').verificationDigest, api.digestOf('shp_greenmtn'))
    assert.notEqual(api.digestOf('shp_greenmtn'), seen)
  })

  test('resubmitting already-verified details shows the support message', async () => {
    api.reset('seed'); api.setVerification('not_started', { verifiedOnSubmit: true }); api.setRole('seller')
    const { page } = await open('/studio/verification')
    await hydrated(page, 'form.vb-dash-form button[type=submit]')
    const form = page.locator('form.vb-dash-form'), field = (name) => form.getByLabel(name, { exact: true })
    await field('Legal name').fill('Sam Seller'); await field('Phone').fill('5550100200'); await field('Business address').fill('1 Test St')
    await field('City').fill('Richmond'); await form.locator('select').selectOption('VA'); await field('ZIP').fill('23219')
    await form.locator('input[type=checkbox]').last().check()
    await page.click('button:has-text("Submit for verification")')
    await page.waitForSelector('.vb-form-error')
    assert.equal(await text(page.locator('.vb-form-error')), 'Contact support to change verified details.')
  })

  test('screenshots: staff form and token dialog at phone, tablet and desktop widths', { skip: !SHOTS && 'set VB_E2E_SCREENSHOT_DIR to save screenshots' }, async () => {
    mkdirSync(SHOTS, { recursive: true })
    for (const [name, width, height] of [['phone', 390, 844], ['tablet', 768, 1024], ['desktop', 1440, 900]]) {
      api.reset('busy')
      const { page } = await openAddStaff(width, height)
      await fillStaff(page, { reason: null }); await submitDialog(page); await page.waitForSelector('#add-staff-reason-error')
      await page.screenshot({ path: join(SHOTS, `staff-form-${name}.png`), fullPage: false })
      await page.fill('#add-staff-reason', 'Joins the support team for launch'); await submitDialog(page); await page.waitForSelector('#enrollment-token')
      await page.screenshot({ path: join(SHOTS, `token-dialog-${name}.png`), fullPage: false })
      const box = await dialog(page).boundingBox()
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, `${name}: the dialog fits the viewport`)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `${name}: no horizontal page scroll`)
    }
  })
})
