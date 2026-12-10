// Browser test for My Shop Dashboard › Bazaar Days (production build + fixture API, signed in as a seller). Bazaar Day
// data comes from the fixture API (tests/support/fixture-api/bazaar-days.mjs, in the API's shapes).
// Main path: Claim your booth → Booth claimed (and listed in My booths) → Withdraw → confirm in the page → claimable again.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { hydrated, setupBrowserSuite, text } from '../support/browser.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open, until } = suite

describe('Bazaar Days in My Shop Dashboard', { skip: suite.skip }, () => {
  beforeEach(() => { api.reset('busy'); api.setRole('seller') })

  test('claim → booth claimed → withdraw with an in-page confirm', async () => {
    const { page, errors } = await open('/studio/bazaar-days')
    const dialogs = []; page.on('dialog', (d) => { dialogs.push(d.type()); d.dismiss() })
    await hydrated(page, 'main article')
    const main = await text(page.locator('main'))
    assert.match(main, /Bazaar Days/)
    assert.match(main, /\d+\/24 booths/)
    assert.match(main, / ET/, 'times are shown in ET')
    assert.match(main, /Claim by /)
    assert.match(main, /Full/, 'the fixture has a full Bazaar Day next month')
    assert.match(main, /Cancelled/)
    assert.match(main, /You haven’t claimed a booth yet/)

    const claim = page.getByRole('button', { name: /^Claim your booth for / }).first()
    const label = await claim.getAttribute('aria-label'), name = label.replace('Claim your booth for ', '')
    const card = page.locator('article', { has: page.getByRole('heading', { name, exact: true }) })
    const before = Number((await text(card)).match(/(\d+)\/24 booths/)[1])
    await claim.click()
    await until(async () => (await text(card)).includes('Booth claimed'))
    assert.match(await text(card), new RegExp(`${before + 1}/24 booths`))
    assert.match(await text(page.locator('#my-booths')), new RegExp(name))
    assert.equal(await page.getByRole('status').first().textContent(), `Booth claimed for ${name}.`)

    await card.getByRole('button', { name: `Withdraw your booth for ${name}` }).click()
    const confirm = card.getByRole('group')
    assert.match(await text(confirm), /Withdraw your booth for .*\?/)
    assert.ok(await confirm.locator('p').evaluate((el) => el === document.activeElement), 'focus moves to the question')
    await confirm.getByRole('button', { name: 'Keep my booth' }).click()
    assert.match(await text(card), /Booth claimed/)

    await card.getByRole('button', { name: `Withdraw your booth for ${name}` }).click()
    await card.getByRole('button', { name: 'Yes, withdraw' }).click()
    await until(async () => (await text(card)).includes('Claim your booth'))
    assert.match(await text(card), new RegExp(`${before}/24 booths`))
    assert.match(await text(page.locator('#my-booths')), /You haven’t claimed a booth yet/)

    assert.deepEqual(dialogs, [], 'no browser alert or confirm')
    assert.deepEqual(errors, [])
  })

  test('the sidebar links to Bazaar Days and the old Event Bazaar pages are gone', async () => {
    const { page } = await open('/studio')
    await hydrated(page, 'aside nav a')
    const links = (await page.locator('aside nav a').allTextContents()).map((s) => s.trim())
    assert.ok(links.includes('Bazaar Days'))
    assert.ok(!links.some((l) => /Apply for a Booth|My Applications/.test(l)))
  })
})
