// MOCK-BACKED browser test for Marketplace Admin › Bazaar Days. Bazaar Day data comes from src/lib/mocks/bazaarDays.ts
// (kept in sessionStorage, so it survives switching the signed-in user in the same tab, as the fixture API allows).
// Path: create draft → publish → seller sees it as claimable → seller claims → admin sees the booth → admin removes it
// with a reason → admin cancels the Bazaar Day with a reason. Plus: roles without access can't open the page.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { hydrated, setupBrowserSuite, text } from '../support/browser.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open, until, url } = suite

/** The 15th of next month (ET): always upcoming, claimable, and on the seller page (this month and next). */
const monthOf = (() => { const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit' }).format(new Date()).split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}` })()
const ahead = monthOf + '-15'

describe('Marketplace Admin › Bazaar Days (mock-backed)', { skip: suite.skip }, () => {
  beforeEach(() => { api.reset('busy') })

  test('draft → publish → seller claims → admin removes the booth → admin cancels', async () => {
    api.setRole('admin')
    const { page, errors } = await open('/admin/bazaar-days/new')
    const dialogs = []; page.on('dialog', (d) => { dialogs.push(d.type()); d.dismiss() })
    await hydrated(page, 'form button[type=submit]')

    // Client-side validation mirrors the database rules and lands on the fields.
    await page.getByLabel('Name').fill('Test Makers Day')
    assert.equal(await page.getByLabel('Web address').inputValue(), 'test-makers-day', 'slug follows the name')
    await page.getByLabel('Date').fill(ahead)
    await page.getByLabel('End time (ET)').fill('09:00')
    await page.getByLabel('Booths (capacity)').fill('0')
    await page.getByLabel('Claims close on (optional)').fill(ahead)
    await page.getByLabel('Claims close at (ET)').fill('11:00')
    await page.getByRole('button', { name: 'Save as draft' }).click()
    const form = await text(page.locator('form'))
    assert.match(form, /The end time must be after the start time/)
    assert.match(form, /at least 1/)
    assert.match(form, /claim deadline must be before the Bazaar Day starts/)
    assert.equal(await page.getByLabel('End time (ET)').getAttribute('aria-invalid'), 'true')

    await page.getByLabel('End time (ET)').fill('16:00')
    await page.getByLabel('Booths (capacity)').fill('2')
    await page.getByLabel('Claims close on (optional)').fill('')
    await page.getByLabel('Claims close at (ET)').fill('')
    await page.getByLabel('Theme (optional)').fill('Test theme')
    await page.getByRole('button', { name: 'Save as draft' }).click()
    await until(() => /\/admin\/bazaar-days\/bd_/.test(page.url()))
    await until(async () => (await text(page.locator('main'))).includes('saved as a draft'))
    const id = new URL(page.url()).pathname.split('/').pop()
    await until(async () => (await text(page.locator('main'))).includes('Save and publish'))
    assert.match(await text(page.locator('main')), /Draft/)

    // A draft is invisible to sellers.
    api.setRole('seller')
    await page.goto(url + '/studio/bazaar-days'); await hydrated(page, 'main article')
    assert.doesNotMatch(await text(page.locator('main')), /Test Makers Day/)

    // Publish.
    api.setRole('admin')
    await page.goto(url + '/admin/bazaar-days/' + id); await hydrated(page, 'form button[type=submit]')
    await page.getByRole('button', { name: 'Save and publish' }).click()
    await until(async () => (await text(page.locator('main'))).includes('is published'))
    await page.goto(url + '/admin/bazaar-days?month=' + monthOf)
    assert.ok(await until(async () => (await text(page.locator('main table'))).includes('Test Makers Day')), 'listed in its month')
    assert.match(await text(page.locator('main table')), /Published.*0\/2 booths/)

    // The seller sees it as claimable and claims it.
    api.setRole('seller')
    await page.goto(url + '/studio/bazaar-days'); await hydrated(page, 'main article')
    const card = page.locator('article', { has: page.getByRole('heading', { name: 'Test Makers Day', exact: true }) })
    assert.match(await text(card), /0\/2 booths/)
    await card.getByRole('button', { name: 'Claim your booth for Test Makers Day' }).click()
    await until(async () => (await text(card)).includes('Booth claimed'))
    assert.match(await text(card), /1\/2 booths/)

    // Admin sees the booth (shop name, city/state only) and removes it with a reason.
    api.setRole('admin')
    await page.goto(url + `/admin/bazaar-days/${id}?tab=booths`)
    await until(async () => (await text(page.locator('main'))).includes('Blue Ridge Clayworks'))
    const booths = await text(page.locator('main'))
    assert.match(booths, /Asheville, NC/)
    assert.doesNotMatch(booths, /@example\.com|seller\.a/, 'no seller emails')
    await page.getByRole('button', { name: 'Remove booth of Blue Ridge Clayworks' }).click()
    const dialog = page.getByRole('alertdialog')
    await dialog.getByRole('button', { name: 'Remove booth' }).click()
    assert.match(await text(dialog), /Enter a reason/, 'the reason is required')
    await dialog.getByLabel('Reason (required)').fill('Duplicate shop listing')
    await dialog.getByRole('button', { name: 'Remove booth' }).click()
    await until(async () => (await text(page.locator('main'))).includes('Removed by Marketplace Admin: Duplicate shop listing'))

    // The seller's booth is gone.
    api.setRole('seller')
    await page.goto(url + '/studio/bazaar-days'); await hydrated(page, 'main article')
    assert.match(await text(page.locator('#my-booths')), /You haven’t claimed a booth yet/)

    // Cancel with a reason.
    api.setRole('admin')
    await page.goto(url + '/admin/bazaar-days/' + id); await hydrated(page, 'form button[type=submit]')
    await page.getByRole('button', { name: 'Cancel Bazaar Day' }).click()
    await page.getByRole('alertdialog').getByLabel('Reason (required)').fill('Weather warning')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel Bazaar Day' }).click()
    await until(async () => (await text(page.locator('main'))).includes('This Bazaar Day was cancelled: Weather warning'))

    api.setRole('seller')
    await page.goto(url + '/studio/bazaar-days'); await hydrated(page, 'main article')
    const after = page.locator('article', { has: page.getByRole('heading', { name: 'Test Makers Day', exact: true }) })
    assert.match(await text(after), /Cancelled/)

    assert.deepEqual(dialogs, [], 'no browser alert or confirm')
    assert.deepEqual(errors, [])
  })

  test('only roles with settings:manage see and open Bazaar Days', async () => {
    for (const role of ['moderator', 'support']) {
      api.setRole(role)
      const { page } = await open('/admin/bazaar-days')
      await hydrated(page, 'aside nav a')
      assert.ok(!(await page.locator('aside nav a').allTextContents()).some((t) => t.trim() === 'Bazaar Days'), role)
      assert.match(await text(page.locator('main')), /Bazaar Days isn’t part of your role/, role)
    }
    for (const role of ['seller', 'buyer']) {
      api.setRole(role)
      const { page } = await open('/admin/bazaar-days')
      await until(() => !new URL(page.url()).pathname.startsWith('/admin'))
      assert.ok(!new URL(page.url()).pathname.startsWith('/admin'), role + ' is sent away from Marketplace Admin')
    }
  })
})
