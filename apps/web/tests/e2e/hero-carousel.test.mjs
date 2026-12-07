// MOCK-BACKED browser tests for the homepage hero carousel and Marketplace Admin › Content management › Hero carousel
// (production build of apps/web + in-memory fixture API). The fixture models routes/hero-carousel.ts (draft, publish,
// version check, Super Admin only). Uploads (POST /api/media) are answered inside the test, because the fixture keeps no
// files; the real upload checks are covered by the API's own tests.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { hydrated, setupBrowserSuite, text } from '../support/browser.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open, until } = suite
const PHOTO = fileURLToPath(new URL('../../public/images/hero/voxbooths-hero-checkout-1600.webp', import.meta.url))
const lastBody = (method, path) => api.requests((r) => r.method === method && r.path === path).at(-1)?.body
const indicator = (page) => text(page.locator('[aria-roledescription=carousel] > span').first())
const shown = (page) => page.evaluate(() => {
  const ul = document.querySelector('main [aria-roledescription=carousel] ul') || document.querySelector('[aria-roledescription=carousel] ul'), r = ul.getBoundingClientRect()
  const i = [...ul.children].findIndex((li) => Math.abs(li.getBoundingClientRect().left - r.left) < 4)
  return { index: i, src: ul.children[i]?.querySelector('img')?.getAttribute('src') }
})
/** Answers POST /api/media like the API: a new URL per file, with the pixel size for the main image. */
async function fakeUploads(page) {
  let n = 0
  await page.route('**/api/media', (route) => { n++; route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ data: { url: `/images/hero/voxbooths-hero-checkout-1200.webp?upload=${n}`, width: 1600, height: 900 } }) }) })
}

describe('hero carousel (mock-backed)', { skip: suite.skip }, () => {
  beforeEach(() => api.reset('seed'))

  test('homepage: two built-in photos, 1/2 → 2/2 with the arrows and the keyboard, the caption card stays', async () => {
    const { page, errors } = await open('/')
    const carousel = page.locator('[aria-roledescription=carousel]')
    assert.equal(await carousel.locator('li').count(), 2)
    assert.equal(await indicator(page), '1/2')
    assert.match(await text(carousel), /Every maker has a story/)
    assert.equal(await page.getByRole('button', { name: 'Previous photo' }).isDisabled(), true)
    await hydrated(page, 'button[aria-label="Next photo"]')
    await page.getByRole('button', { name: 'Next photo' }).click()
    await until(async () => (await indicator(page)) === '2/2')
    assert.equal(await indicator(page), '2/2')
    await until(async () => (await shown(page)).index === 1)
    assert.match((await shown(page)).src, /voxbooths-hero-checkout/)
    assert.equal(await page.getByRole('button', { name: 'Next photo' }).isDisabled(), true)
    await carousel.locator('ul').focus(); await page.keyboard.press('ArrowLeft')
    await until(async () => (await indicator(page)) === '1/2')
    assert.equal(await indicator(page), '1/2')
    assert.deepEqual(errors, [])
  })

  test('phone: arrows are hidden, a swipe changes the photo and the indicator', async () => {
    const { page } = await open('/', { width: 390, height: 844 })
    assert.equal(await page.getByRole('button', { name: 'Next photo' }).isVisible(), false)
    const ul = page.locator('[aria-roledescription=carousel] ul')
    await ul.scrollIntoViewIfNeeded()
    await ul.evaluate((el) => el.scrollTo({ left: el.clientWidth }))
    await until(async () => (await indicator(page)) === '2/2')
    assert.equal(await indicator(page), '2/2')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  })

  test('admin: add, describe, reorder and delete, save a draft, publish, and the homepage follows', async () => {
    api.setRole('admin')
    const { page, errors } = await open('/admin/hero-carousel')
    await fakeUploads(page)
    assert.equal(await text(page.locator('main h1')), 'Hero carousel')
    assert.match(await text(page.locator('main')), /Live and up to date/)
    assert.equal(await page.getByRole('button', { name: 'Publish changes' }).isDisabled(), true)
    assert.equal(await page.locator('main ol > li').count(), 2)

    // Add a photo with the Add image button: it uploads, shows as New and gets a preview.
    await hydrated(page, 'main input[type=file][multiple]')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Add image' }).click()])
    await chooser.setFiles(PHOTO)
    await until(async () => (await page.locator('main ol > li').count()) === 3 && !(await page.getByText('Uploading…').count()))
    assert.match(await text(page.locator('main ol > li').nth(2)), /New/)
    assert.match(await text(page.locator('main')), /Unsaved changes/)
    assert.ok(await page.getByRole('heading', { name: 'Preview of your changes' }).count())

    // A photo without a description can't be saved.
    await page.getByRole('button', { name: 'Save changes' }).click()
    assert.match(await text(page.locator('main')), /Describe photo 3/)
    assert.equal(api.requests((r) => r.path === '/api/admin/hero-carousel/draft').length, 0)
    await page.locator('main ol > li').nth(2).getByLabel(/Image description/).fill('Shoppers at the counter of a maker’s booth')

    // Move the new photo to the front, delete the old second photo (with a confirmation), then save.
    await page.getByRole('button', { name: 'Move photo 3 up' }).click()
    await page.getByRole('button', { name: 'Move photo 2 up' }).click()
    await page.getByRole('button', { name: 'Delete photo 3' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete photo' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await until(async () => /Saved, not published/.test(await text(page.locator('main'))))
    assert.match(await text(page.locator('main')), /Changes saved\. They are not on the homepage until you publish them\./)
    const saved = lastBody('PUT', '/api/admin/hero-carousel/draft')
    assert.equal(saved.version, 0)
    assert.deepEqual(saved.images.map((i) => i.alt), ['Shoppers at the counter of a maker’s booth', 'Two shoppers browsing lit wooden shelves of maker products at a VoxBooths booth'])
    assert.match(saved.images[0].url, /upload=1/)
    assert.deepEqual(saved.images[0].variants.map((v) => v.width), [800, 1200])

    // Publish: the homepage now shows the new first photo, still 1/2.
    await page.getByRole('button', { name: 'Publish changes' }).click()
    await until(async () => /Live and up to date/.test(await text(page.locator('main'))))
    assert.match(await text(page.locator('main')), /Published\. The homepage now shows 2 photos\./)
    assert.equal(lastBody('POST', '/api/admin/hero-carousel/publish').version, 1)
    const home = await open('/')
    assert.equal(await indicator(home.page), '1/2')
    assert.match((await shown(home.page)).src, /upload=1/)
    assert.deepEqual(errors, [])
  })

  test('admin: a hidden photo stays in the list but leaves the homepage; at least one must stay shown', async () => {
    api.setRole('admin')
    const { page, errors } = await open('/admin/hero-carousel')
    await hydrated(page, 'main input[type=file][multiple]')
    await page.getByRole('button', { name: 'Hide photo 2' }).click()
    assert.match(await text(page.locator('main ol > li').nth(1)), /Hidden from the homepage/)
    assert.match(await text(page.locator('main')), /1 hidden/)
    // Hiding every photo can't be saved.
    await page.getByRole('button', { name: 'Hide photo 1' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    assert.match(await text(page.locator('main')), /Show at least one photo on the homepage/)
    assert.equal(api.requests((r) => r.path === '/api/admin/hero-carousel/draft').length, 0)
    // Show photo 1 again and publish with photo 2 hidden.
    await page.getByRole('button', { name: 'Show photo 1' }).click()
    await page.getByRole('button', { name: 'Publish changes' }).click()
    await until(async () => /Live and up to date/.test(await text(page.locator('main'))))
    assert.deepEqual(lastBody('PUT', '/api/admin/hero-carousel/draft').images.map((i) => i.hidden === true), [false, true])
    assert.match(await text(page.locator('main')), /The homepage now shows 1 photo\./)
    const home = await open('/')
    const carousel = home.page.locator('[aria-roledescription=carousel]')
    assert.equal(await carousel.locator('li').count(), 1)
    assert.equal(await carousel.locator(':scope > span').count(), 0, 'no indicator for a single photo')
    assert.deepEqual(errors, [])
  })

  test('admin: a change made elsewhere in the meantime is refused, not overwritten', async () => {
    api.setRole('admin')
    const { page } = await open('/admin/hero-carousel')
    await hydrated(page, 'main input[type=file][multiple]')
    // Someone else publishes first (version 0 → 1).
    api.otherAdminPublishesHero()
    await page.getByRole('button', { name: 'Move photo 2 up' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await until(async () => /Someone else changed the hero carousel/.test(await text(page.locator('main'))))
    assert.match(await text(page.locator('main')), /Someone else changed the hero carousel/)
  })

  test('a Moderator gets an explanation and the page calls no carousel endpoint', async () => {
    api.setRole('moderator'); api.clearRequests()
    const { page } = await open('/admin/hero-carousel')
    assert.match(await text(page.locator('main h1')), /isn’t part of your role/)
    assert.equal(api.requests((r) => r.path.startsWith('/api/admin/hero-carousel')).length, 0)
  })
})
