// MOCK-BACKED: the live site on Netlify flashed on every page. Netlify inserts a line break and a promotional HTML
// comment into <head>; React found nodes it never rendered, threw the server HTML away and rebuilt the page in the
// browser (React error #418). This serves each page the way Netlify does and checks React hydrates it as sent.
import { after, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { setupBrowserSuite } from '../support/browser.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { open, url } = suite

// The exact shape Netlify serves: right after <meta charSet>, a line break, the comment, another line break.
const NETLIFY_COMMENT = '\n<!-- This site is hosted on Netlify. Anyone can build and deploy a site\n     like this one for free: https://netlify.new/ -->\n'
const likeNetlify = async (page, path) => {
  await page.route(url + path, async (route) => {
    const response = await route.fetch()
    const html = await response.text()
    assert.ok(html.includes('<meta charSet="utf-8"/>'), 'the page starts its <head> with <meta charSet>')
    await route.fulfill({ response, body: html.replace('<meta charSet="utf-8"/>', '<meta charSet="utf-8"/>' + NETLIFY_COMMENT) })
  })
}

describe('pages served with the comment Netlify adds to <head> (mock-backed)', { skip: suite.skip }, () => {
  for (const path of ['/', '/products', '/makers', '/cart']) {
    test(`${path} hydrates without React error #418 and keeps the server HTML`, async () => {
      const { page, errors } = await open(null)
      await likeNetlify(page, path)
      await page.goto(url + path, { waitUntil: 'networkidle' })
      await page.waitForTimeout(800)
      assert.deepEqual(errors.filter((e) => /#418|#423|hydrat/i.test(e)), [])
      assert.equal(await page.evaluate(() => [...document.head.childNodes].some((n) => n.nodeType === 8)), false, 'no comment is left in <head>')
    })
  }

  test('the server header element survives hydration (no rebuild)', async () => {
    const { page, errors } = await open(null)
    await likeNetlify(page, '/cart')
    await page.goto(url + '/cart', { waitUntil: 'commit' })
    await page.waitForSelector('header')
    await page.evaluate(() => { document.querySelector('header').dataset.fromServer = '1' })
    await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
    assert.equal(await page.locator('header[data-from-server="1"]').count(), 1)
    assert.deepEqual(errors, [])
  })
})
