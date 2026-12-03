// MOCK-BACKED browser tests for Marketplace Admin content: Home page (hero, tile), category photos and listing photos.
// They check the full browser workflow (pick file → checks → preview → optimise → upload with progress → save) and
// that the public pages show the saved photos. The API's own rules are tested in apps/api/test/admin-cms.cases.ts.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { hydrated, setupBrowserSuite, text } from '../support/browser.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open, until } = suite
const asRole = async (role, path, size) => { api.setRole(role); return open(path, size) }
const lastBody = (method, path) => api.requests((r) => r.method === method && r.path === path).at(-1)?.body
const uploads = () => api.requests((r) => r.method === 'POST' && r.path === '/api/media').length

// A real PNG (so the browser can decode, resize and re-encode it), w × h in one colour.
function png(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => [r, g, b][i % 3])])
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))])
}
const photo = (name, colour = [190, 120, 60], w = 3000, h = 1500) => ({ name, mimeType: 'image/png', buffer: png(w, h, colour) })
const pick = async (page, label, file) => {
  // Clicking the photo slot must open the file picker.
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: label, exact: false }).first().click()])
  await chooser.setFiles(file)
}
const heroImg = (page) => page.locator('main section').first().locator('img').first()

describe('Marketplace Admin content (mock-backed)', { skip: suite.skip }, () => {
  beforeEach(() => api.reset('default'))

  test('hero: upload with preview and progress, alt text required, publish, and the home page shows it', async () => {
    const { page, errors } = await asRole('admin', '/admin/home')
    await hydrated(page, 'form button[type=submit]')
    assert.equal(await page.locator('form button[type=submit]').isDisabled(), true, 'nothing to publish yet')
    await pick(page, 'Upload photo for wide screens', photo('hero.png'))
    await until(async () => (await page.getByRole('button', { name: /Replace photo for wide screens/ }).count()) > 0, 15000)
    assert.equal(uploads(), 1)
    // The upload was optimised in the browser: WebP, resized to the slot's 2400px limit.
    const url = await page.locator('form img').first().getAttribute('src')
    assert.match(url, /^\/uploads\/staff_m_\d+\.webp$/)
    const size = await page.evaluate((u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.src = u }), url)
    assert.deepEqual(size, [2400, 1200])

    // Publishing without describing the photo is refused with a field error; nothing is saved.
    await page.click('form button[type=submit]')
    await until(async () => (await text(page.locator('[role=alert]'))).length > 0)
    assert.match(await page.locator('form').textContent(), /Describe the photo for people who can’t see it/)
    await page.fill('input[maxlength="140"]', 'Maker glazing a bowl at a wheel')
    await page.fill('input[maxlength="90"]', 'Holiday makers market')
    await page.click('form button[type=submit]')
    await until(async () => /Published/.test(await text(page.locator('[role=status]'))))
    const saved = lastBody('PUT', '/api/admin/settings')
    assert.deepEqual(Object.keys(saved), ['homeHero'], 'only what changed is sent')
    assert.equal(saved.homeHero.desktopImage, url)

    // Public home page: server-rendered with the new hero (no code change, no redeploy).
    api.setRole(null)
    const home = await open('/')
    assert.equal(await heroImg(home.page).getAttribute('src'), url)
    assert.equal(await heroImg(home.page).getAttribute('alt'), 'Maker glazing a bowl at a wheel')
    assert.equal(await heroImg(home.page).getAttribute('fetchpriority'), 'high')
    assert.equal(await text(home.page.locator('h1')), 'Holiday makers market')
    const raw = await (await fetch(suite.url + '/')).text()
    assert.ok(raw.includes(url), 'the hero photo is in the first HTML')
    assert.deepEqual(errors, []); assert.deepEqual(home.errors, [])
  })

  test('hero: phone photo, replace, restore previous and back to the built-in photo', async () => {
    const { page } = await asRole('admin', '/admin/home')
    await hydrated(page, 'form button[type=submit]')
    await pick(page, 'Upload photo for wide screens', photo('a.png', [200, 60, 60]))
    await until(async () => (await page.getByRole('button', { name: /Replace photo for wide screens/ }).count()) > 0, 15000)
    await pick(page, 'Upload photo for phones', photo('phone.png', [60, 60, 200], 1200, 1200))
    await until(async () => (await page.getByRole('button', { name: /Replace photo for phones/ }).count()) > 0, 15000)
    await page.fill('input[maxlength="140"]', 'First photo')
    await page.click('form button[type=submit]')
    await until(async () => /Published/.test(await text(page.locator('[role=status]'))))
    const first = lastBody('PUT', '/api/admin/settings').homeHero

    // Phones get the phone photo through <picture>; wide screens the wide one.
    api.setRole(null)
    const phone = await open('/', { width: 390, height: 844 })
    assert.equal(await phone.page.locator('main section').first().locator('picture source').getAttribute('srcset'), first.mobileImage)
    assert.match(await heroImg(phone.page).evaluate((i) => i.currentSrc), new RegExp(first.mobileImage.replace(/\//g, '\\/') + '$'))

    // Replace the wide photo, publish, then restore the previous one.
    api.setRole('admin')
    const again = await open('/admin/home'); const p2 = again.page
    await hydrated(p2, 'form button[type=submit]')
    await pick(p2, 'Replace photo for wide screens', photo('b.png', [60, 160, 60]))
    await until(async () => (await p2.locator('form img').first().getAttribute('src')) !== first.desktopImage, 15000)
    await p2.click('form button[type=submit]')
    await until(async () => /Published/.test(await text(p2.locator('[role=status]'))))
    await p2.getByRole('button', { name: 'Restore previous photo' }).click()
    await p2.click('form button[type=submit]')
    await until(async () => lastBody('PUT', '/api/admin/settings')?.homeHero?.desktopImage === first.desktopImage)

    // Remove (with confirmation) goes back to the built-in photo and drops the phone photo with it.
    await until(async () => (await p2.getByRole('button', { name: /Use built-in photo/ }).count()) > 0)
    await p2.getByRole('button', { name: /Use built-in photo/ }).first().click()
    await p2.locator('[role=alertdialog] button', { hasText: 'Use built-in photo' }).click()
    await p2.click('form button[type=submit]')
    await until(async () => lastBody('PUT', '/api/admin/settings')?.homeHero?.desktopImage === '')
    assert.equal(lastBody('PUT', '/api/admin/settings').homeHero.mobileImage, '')
    api.setRole(null)
    const back = await open('/')
    assert.equal(await heroImg(back.page).getAttribute('src'), '/images/visitor-hero-artisan.webp')
  })

  test('a file that is not JPG, PNG or WebP is refused before upload', async () => {
    const { page } = await asRole('admin', '/admin/home')
    await hydrated(page, 'form button[type=submit]')
    await pick(page, 'Upload photo for wide screens', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') })
    await until(async () => (await text(page.locator('[role=alert]'))).length > 0)
    assert.match(await text(page.locator('[role=alert]')), /Use a JPG, PNG or WebP photo/)
    await pick(page, 'Upload photo for wide screens', { name: 'anim.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') })
    assert.equal(uploads(), 0, 'nothing was uploaded')
  })

  test('listing photos: click the thumbnail, add, make main, remove, save; the product page shows the new main photo', async () => {
    // Viewed before the change, so a cached server render would show the old photo afterwards.
    const before = await open('/product/tenmoku-glazed-tea-bowl')
    const oldMain = await before.page.locator('main img[alt="Tenmoku Glazed Tea Bowl"]').first().getAttribute('src')
    const { page } = await asRole('admin', '/admin/products')
    await page.getByRole('button', { name: /^Photos of Tenmoku Glazed Tea Bowl/ }).first().click()
    const panel = page.locator('[role=dialog]')
    await panel.waitFor()
    assert.equal(await panel.locator('img').count(), 1)
    await pick(page, 'Upload add a photo', photo('new.png', [30, 90, 160], 2400, 2400))
    await until(async () => (await panel.locator('img').count()) === 2, 15000)
    await panel.getByRole('button', { name: /Make main/ }).click()
    // Remove the old photo (now photo 2), confirming in the dialog.
    await panel.getByRole('button', { name: /Remove photo 2/ }).click()
    await page.locator('[role=alertdialog] button', { hasText: 'Remove' }).click()
    await panel.getByRole('button', { name: 'Save photos' }).click()
    await until(async () => /Photos of “Tenmoku Glazed Tea Bowl” saved/.test(await text(page.locator('[role=status]'))))
    const images = lastBody('PATCH', '/api/admin/products/prd_001').images
    assert.equal(images.length, 1); assert.match(images[0], /^\/uploads\/staff_m_\d+\.webp$/)

    api.setRole(null)
    const product = await open('/product/tenmoku-glazed-tea-bowl')
    assert.notEqual(oldMain, images[0])
    assert.equal(await product.page.locator('main img[alt="Tenmoku Glazed Tea Bowl"]').first().getAttribute('src'), images[0])
    const raw = await (await fetch(suite.url + '/product/tenmoku-glazed-tea-bowl')).text()
    assert.ok(raw.includes(images[0]) && !raw.includes(oldMain), 'the server render already has the new photo, not a cached old one')
  })

  test('category photo: added in Categories, shown on the home page tile', async () => {
    const { page } = await asRole('admin', '/admin/categories')
    await page.getByRole('button', { name: 'Add photo for Jewelry & Accessories' }).click()
    await pick(page, 'Upload jewelry & accessories photo', photo('jewelry.png', [150, 120, 40], 1600, 1200))
    const panel = page.locator('[role=dialog]')
    await until(async () => (await panel.locator('img').count()) === 1, 15000)
    await panel.getByRole('button', { name: 'Save photo' }).click()
    await until(async () => /Photo for Jewelry & Accessories saved/.test(await text(page.locator('[role=status]'))))
    const image = lastBody('PATCH', '/api/admin/categories/jewelry-accessories').image
    assert.match(image, /^\/uploads\/staff_m_\d+\.webp$/)
    api.setRole(null)
    const home = await open('/')
    const tile = home.page.locator('a[href="/products?category=jewelry-accessories"] img')
    await tile.scrollIntoViewIfNeeded()
    assert.equal(await tile.getAttribute('src'), image)
  })

  test('who can use it: moderators and support get no Home page; buyers are sent away; uploads need a seller or staff account', async () => {
    for (const role of ['moderator', 'support']) {
      api.clearRequests()
      const { page } = await asRole(role, '/admin/home')
      assert.match(await text(page.locator('main h1')), /isn’t part of your role/)
      assert.equal(api.requests((r) => r.path === '/api/admin/settings').length, 0)
    }
    const { page } = await asRole('buyer', '/admin/home')
    await until(async () => !new URL(page.url()).pathname.startsWith('/admin'))
    assert.ok(!new URL(page.url()).pathname.startsWith('/admin'))
    const status = await page.evaluate(async () => { const f = new FormData(); f.append('file', new Blob(['x']), 'x.png'); return (await fetch('/api/media', { method: 'POST', body: f, headers: { Authorization: 'Bearer fixture-role-token' } })).status })
    assert.equal(status, 403)
  })
})
