// MOCK-BACKED: the production build links and serves the web app manifest and its icons.
import { after, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { setupBrowserSuite } from '../support/browser.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())

describe('installable web app (mock-backed)', { skip: suite.skip }, () => {
  test('every page links the manifest; it and its icons are served', async () => {
    for (const path of ['/', '/products']) {
      const { page } = await suite.open(path)
      assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'), '/manifest.webmanifest', path)
      assert.match(await page.locator('link[rel="apple-touch-icon"]').first().getAttribute('href') || '', /apple-icon/, path)
    }
    const { page } = await suite.open('/')
    const result = await page.evaluate(async () => {
      const res = await fetch('/manifest.webmanifest'); const m = await res.json()
      const icons = await Promise.all(m.icons.map(async (i) => { const r = await fetch(i.src); return [i.src, r.status, r.headers.get('content-type')] }))
      return { status: res.status, theme: m.theme_color, display: m.display, icons, sw: 'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0 }
    })
    assert.equal(result.status, 200); assert.equal(result.theme, '#1B63E0'); assert.equal(result.display, 'standalone')
    for (const [src, status, type] of result.icons) { assert.equal(status, 200, src); assert.match(type || '', /image\/png/, src) }
    assert.equal(result.sw, 0, 'no service worker is registered')
  })
})
