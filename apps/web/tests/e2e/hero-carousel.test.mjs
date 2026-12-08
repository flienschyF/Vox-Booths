// MOCK-BACKED browser tests for the homepage hero carousel and Marketplace Admin › Content management › Hero carousel
// (production build of apps/web + in-memory fixture API). The fixture models routes/hero-carousel.ts (draft, publish,
// version check, Super Admin only, slide text and button checks). Uploads (POST /api/media) are answered inside the test,
// because the fixture keeps no files; the real upload checks are covered by the API's own tests.
import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { hydrated, setupBrowserSuite, text } from '../support/browser.mjs'

const suite = await setupBrowserSuite()
after(() => suite.close?.())
const { api, open, until } = suite
const PHOTO = fileURLToPath(new URL('../../public/images/hero/booth-checkout-1600.webp', import.meta.url))
const CAROUSEL = 'main [aria-roledescription=carousel]'
const lastBody = (method, path) => api.requests((r) => r.method === method && r.path === path).at(-1)?.body
const counter = (page) => text(page.locator(`${CAROUSEL} [data-hero-counter]`))
const slides = (page) => page.locator(`${CAROUSEL} li[aria-roledescription=slide]`)
/** The slide in view: its index, photo and text (read from the layout, not from component state). */
const shown = (page) => page.evaluate((sel) => {
  const box = document.querySelector(sel + ' ul').parentElement.getBoundingClientRect()
  const lis = [...document.querySelectorAll(sel + ' li[aria-roledescription=slide]')]
  const i = lis.findIndex((li) => Math.abs(li.getBoundingClientRect().left - box.left) < 4)
  const li = lis[i]
  return { index: i, src: li?.querySelector('img')?.getAttribute('src'), position: li?.querySelector('img')?.style.objectPosition, text: li?.textContent.replace(/\s+/g, ' ').trim(), link: li?.querySelector('a')?.getAttribute('href') ?? null, hidden: li?.getAttribute('aria-hidden') }
}, CAROUSEL)
/** Answers POST /api/media like the API: a new URL per file, with the pixel size for the main image. */
async function fakeUploads(page) {
  let n = 0
  await page.route('**/api/media', (route) => { n++; route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ data: { url: `/images/hero/booth-checkout-1200.webp?upload=${n}`, width: 1600, height: 900 } }) }) })
}
/** A drag with the mouse from (x0, y) to (x1, y) in small steps. */
async function drag(page, x0, x1, y) {
  await page.mouse.move(x0, y); await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 12, y)
  await page.mouse.up()
}
/** A real touch gesture (Chrome DevTools Protocol touch events) from (x0, y0) to (x1, y1). */
async function touch(context, page, [x0, y0], [x1, y1]) {
  const cdp = await context.newCDPSession(page)
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await send('touchStart', x0, y0)
  for (let i = 1; i <= 12; i++) { await send('touchMove', x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12); await page.waitForTimeout(16) }
  await send('touchEnd')
}

describe('hero carousel (mock-backed)', { skip: suite.skip }, () => {
  beforeEach(() => api.reset('seed'))

  test('homepage: three slides with their own text and buttons, Next Bazaar Day first; 01 / 03 → 02 / 03 → 03 / 03 with the arrows and the keyboard', async () => {
    const { page, errors } = await open('/')
    assert.equal(await slides(page).count(), 3)
    assert.equal(await counter(page), '01 / 03')
    let s = await shown(page)
    assert.match(s.text, /^Next Bazaar Day.*Explore the booths$/)
    assert.match(s.src, /booth-bazaar-day/)
    assert.equal(s.link, '/makers')
    assert.equal(await page.getByRole('button', { name: 'Previous slide' }).getAttribute('aria-disabled'), 'true')
    // The slide out of view is hidden from screen readers and can't be reached with Tab.
    assert.equal(await slides(page).nth(1).getAttribute('aria-hidden'), 'true')
    assert.notEqual(await slides(page).nth(1).getAttribute('inert'), null)
    // The first photo loads first; the second waits until the page has loaded.
    const imgs = await page.locator(`${CAROUSEL} img`).evaluateAll((list) => list.map((i) => [i.getAttribute('fetchpriority'), i.getAttribute('loading')]))
    assert.deepEqual(imgs[0], ['high', 'eager'])
    assert.equal(imgs[1][0], 'low')

    await hydrated(page, 'button[aria-label="Next slide"]')
    await page.getByRole('button', { name: 'Next slide' }).click()
    await until(async () => (await counter(page)) === '02 / 03' && (await shown(page)).index === 1)
    assert.equal(await counter(page), '02 / 03')
    s = await shown(page)
    assert.match(s.src, /booth-shelves/)
    assert.match(s.text, /^Every maker has a story\.\s*Meet the people behind the products.*Meet the Makers$/)
    assert.equal(s.hidden, null)
    assert.match(await text(page.locator(`${CAROUSEL} [aria-live]`)), /Slide 2 of 3: Every maker has a story/)
    await page.getByRole('button', { name: 'Next slide' }).click()
    await until(async () => (await counter(page)) === '03 / 03' && (await shown(page)).index === 2)
    s = await shown(page)
    assert.match(s.src, /booth-checkout/)
    assert.match(s.text, /^Your Business\. Your Booth\. Your Marketplace\..*Open Your Shop$/)
    assert.equal(s.link, '/sell')
    assert.equal(await page.getByRole('button', { name: 'Next slide' }).getAttribute('aria-disabled'), 'true')

    // Keyboard on the slides: Left, End, Home.
    await page.locator(`${CAROUSEL} ul`).focus()
    await page.keyboard.press('ArrowLeft')
    await until(async () => (await counter(page)) === '02 / 03')
    assert.equal(await counter(page), '02 / 03')
    await page.keyboard.press('End')
    await until(async () => (await counter(page)) === '03 / 03')
    await page.keyboard.press('Home')
    await until(async () => (await counter(page)) === '01 / 03' && (await shown(page)).index === 0)
    assert.equal((await shown(page)).index, 0)
    assert.deepEqual(errors, [])
  })

  test('desktop: a mouse drag changes the slide; a drag that starts on the button never follows its link; a click does', async () => {
    const { page, errors } = await open('/')
    await hydrated(page, 'button[aria-label="Next slide"]')
    const frame = await slides(page).first().boundingBox()
    await drag(page, frame.x + frame.width * 0.8, frame.x + frame.width * 0.2, frame.y + 80)
    await until(async () => (await counter(page)) === '02 / 03')
    assert.equal(await counter(page), '02 / 03')
    // A short drag springs back.
    await drag(page, frame.x + frame.width * 0.5, frame.x + frame.width * 0.5 + 30, frame.y + 80)
    await page.waitForTimeout(400)
    assert.equal(await counter(page), '02 / 03')
    // Start the drag on “Meet the Makers” and pull right: the slide changes, the page stays.
    const button = await slides(page).nth(1).getByRole('link', { name: 'Meet the Makers' }).boundingBox()
    await drag(page, button.x + button.width / 2, button.x + button.width / 2 + 260, button.y + button.height / 2)
    await until(async () => (await counter(page)) === '01 / 03')
    assert.equal(await counter(page), '01 / 03')
    await page.waitForTimeout(300)
    assert.equal(new URL(page.url()).pathname, '/')
    // A plain click on the button opens its page.
    await slides(page).first().getByRole('link', { name: 'Explore the booths' }).click()
    await page.waitForURL('**/makers')
    assert.equal(new URL(page.url()).pathname, '/makers')
    assert.deepEqual(errors, [])
  })

  test('phone: a touch swipe changes the slide, a vertical swipe scrolls the page, the text sits below the photo', async () => {
    const { context, page, errors } = await open('/', { width: 390, height: 844 })
    await hydrated(page, 'button[aria-label="Next slide"]')
    assert.equal(await page.getByRole('button', { name: 'Next slide' }).isVisible(), true, 'arrows stay available on phones')
    const li = slides(page).first()
    const centre = async () => { await li.evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200); return li.boundingBox() }
    const box = await centre()
    const frame = await li.locator('div').first().boundingBox()
    const link = await li.getByRole('link').boundingBox()
    assert.ok(link.y >= frame.y + frame.height, 'the button is below the photo on phones')
    // Vertical swipe over the photo: the page scrolls, the slide stays.
    const y0 = await page.evaluate(() => scrollY)
    await touch(context, page, [box.x + 150, box.y + 180], [box.x + 160, box.y + 40])
    await page.waitForTimeout(500)
    assert.equal(await counter(page), '01 / 03')
    assert.ok((await page.evaluate(() => scrollY)) > y0, 'the page scrolled')
    // Sideways swipe: next slide.
    const now = await centre()
    await touch(context, page, [now.x + now.width * 0.85, now.y + 100], [now.x + now.width * 0.25, now.y + 104])
    await until(async () => (await counter(page)) === '02 / 03')
    assert.equal(await counter(page), '02 / 03')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    assert.deepEqual(errors, [])
  })

  test('reduced motion: slides change instantly', async () => {
    const { page } = await open()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(suite.url + '/', { waitUntil: 'networkidle' })
    assert.equal(await page.locator(`${CAROUSEL} ul`).evaluate((el) => getComputedStyle(el).transitionDuration), '0s')
    await hydrated(page, 'button[aria-label="Next slide"]')
    await page.getByRole('button', { name: 'Next slide' }).click()
    await until(async () => (await shown(page)).index === 1, 1000)
    assert.equal((await shown(page)).index, 1)
  })

  test('admin: edit a slide’s text, button and focal point, refuse an unsafe link, save, publish; the homepage follows', async () => {
    api.setRole('admin')
    const { page, errors } = await open('/admin/hero-carousel')
    assert.equal(await text(page.locator('main h1')), 'Hero carousel')
    assert.match(await text(page.locator('main')), /Live and up to date/)
    assert.equal(await page.getByRole('button', { name: 'Publish changes' }).isDisabled(), true)
    await hydrated(page, 'main input[type=file][multiple]')

    await page.getByRole('button', { name: 'Edit slide 1' }).click()
    assert.equal(await page.getByRole('button', { name: 'Close slide 1' }).getAttribute('aria-expanded'), 'true')
    await page.getByLabel('Headline', { exact: true }).fill('Handmade, from the maker’s hands to yours.')
    await page.getByLabel('Description', { exact: true }).fill('Small-batch goods from independent makers across the U.S.')
    await page.getByLabel('Button text').fill('Shop All')
    await page.getByLabel('Opens').fill('/products')
    await page.getByLabel('Focal point on slide 1, left to right').fill('30')
    assert.match(await text(page.locator('main')), /Unsaved changes/)
    // The preview follows the form.
    assert.match(await text(page.locator('[aria-label^="Preview of the hero carousel"]')), /Handmade, from the maker’s hands to yours\./)

    // Slide 2: an unsafe link is refused in the form and never sent.
    await page.getByRole('button', { name: 'Edit slide 2' }).click()
    await page.getByLabel('Opens').fill('javascript:alert(1)')
    await page.getByLabel('Opens').blur()
    assert.match(await text(page.locator('main')), /Use a page on this site that starts with \//)
    await page.getByRole('button', { name: 'Save changes' }).click()
    assert.match(await text(page.locator('main')), /Slide 2: Use a page on this site/)
    assert.equal(api.requests((r) => r.path === '/api/admin/hero-carousel/draft').length, 0)
    // Removing the button (both fields empty) is fine: the button is optional.
    await page.getByLabel('Button text').fill('')
    await page.getByLabel('Opens').fill('')

    await page.getByRole('button', { name: 'Save changes' }).click()
    await until(async () => /Saved, not published/.test(await text(page.locator('main'))))
    assert.match(await text(page.locator('main')), /Changes saved\. They are not on the homepage until you publish them\./)
    const saved = lastBody('PUT', '/api/admin/hero-carousel/draft')
    assert.equal(saved.version, 0)
    assert.deepEqual([saved.images[0].headline, saved.images[0].description, saved.images[0].cta, saved.images[0].focal],
      ['Handmade, from the maker’s hands to yours.', 'Small-batch goods from independent makers across the U.S.', { label: 'Shop All', url: '/products' }, { x: 30, y: 50 }])
    assert.equal(saved.images[1].cta, undefined)
    assert.equal(saved.images[1].headline, 'Every maker has a story.')

    await page.getByRole('button', { name: 'Publish changes' }).click()
    await until(async () => /Live and up to date/.test(await text(page.locator('main'))))
    assert.match(await text(page.locator('main')), /Published\. The homepage now shows 3 slides\./)
    assert.equal(lastBody('POST', '/api/admin/hero-carousel/publish').version, 1)

    const home = await open('/')
    const first = await shown(home.page)
    assert.match(first.text, /^Handmade, from the maker’s hands to yours\..*Shop All$/)
    assert.equal(first.link, '/products')
    assert.equal(first.position, '30% 50%')
    assert.equal(await slides(home.page).nth(1).locator('a').count(), 0, 'slide 2 has no button now')
    assert.deepEqual(errors, [])
  })

  test('admin: add, describe, reorder and delete slides, save a draft, publish, and the homepage follows', async () => {
    api.setRole('admin')
    const { page, errors } = await open('/admin/hero-carousel')
    await fakeUploads(page)
    assert.equal(await page.locator('main ol > li').count(), 3 + 3) // the live strip (3) and the slide list (3)
    const list = page.locator('main ol').filter({ has: page.getByRole('button', { name: 'Edit slide 1' }) })

    // Add a slide with the Add slide button: it uploads, shows as New, opens, and asks for its description.
    await hydrated(page, 'main input[type=file][multiple]')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Add slide' }).click()])
    await chooser.setFiles(PHOTO)
    await until(async () => (await list.locator(':scope > li').count()) === 4 && !(await page.getByText('Uploading…').count()))
    assert.match(await text(list.locator(':scope > li').nth(3)), /New/)
    await until(async () => (await page.evaluate(() => document.activeElement?.id || '')).startsWith('hc-alt-'), 3000)
    assert.ok((await page.evaluate(() => document.activeElement?.id || '')).startsWith('hc-alt-'), 'focus moves to the new slide’s image description')
    assert.match(await text(page.locator('main')), /Unsaved changes/)

    // A slide without an image description can't be saved.
    await page.getByRole('button', { name: 'Save changes' }).click()
    assert.match(await text(page.locator('main')), /Describe the image on slide 4/)
    assert.equal(api.requests((r) => r.path === '/api/admin/hero-carousel/draft').length, 0)
    await page.getByLabel('Image description (required)').fill('Shoppers at the counter of a maker’s booth')
    await page.getByLabel('Headline', { exact: true }).fill('Meet a maker today.')

    // Move the new slide to the front, delete the old second slide (with a confirmation), then save.
    await page.getByRole('button', { name: 'Move slide 4 up' }).click()
    await page.getByRole('button', { name: 'Move slide 3 up' }).click()
    await page.getByRole('button', { name: 'Move slide 2 up' }).click()
    await page.getByRole('button', { name: 'Delete slide 4' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete slide' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await until(async () => /Saved, not published/.test(await text(page.locator('main'))))
    const saved = lastBody('PUT', '/api/admin/hero-carousel/draft')
    assert.deepEqual(saved.images.map((i) => i.alt), ['Shoppers at the counter of a maker’s booth', 'A robot assistant welcoming two shoppers to a lit maker booth with a Bazaar Day banner', 'Two shoppers browsing lit wooden shelves of maker products at a booth'])
    assert.deepEqual(saved.images.map((i) => i.headline), ['Meet a maker today.', 'Next Bazaar Day', 'Every maker has a story.'])
    assert.match(saved.images[0].url, /upload=1/)
    assert.deepEqual(saved.images[0].variants.map((v) => v.width), [800, 1200])

    // Publish: the homepage now shows the new first slide, still 01 / 03.
    await page.getByRole('button', { name: 'Publish changes' }).click()
    await until(async () => /Live and up to date/.test(await text(page.locator('main'))))
    const home = await open('/')
    assert.equal(await counter(home.page), '01 / 03')
    const first = await shown(home.page)
    assert.match(first.src, /upload=1/)
    assert.equal(first.text, 'Meet a maker today.')
    assert.deepEqual(errors, [])
  })

  test('admin: a hidden slide stays in the list but leaves the homepage; at least one must stay shown', async () => {
    api.setRole('admin')
    const { page, errors } = await open('/admin/hero-carousel')
    await hydrated(page, 'main input[type=file][multiple]')
    await page.getByRole('button', { name: 'Hide slide 2' }).click()
    assert.match(await text(page.getByRole('button', { name: 'Show slide 2' }).locator('xpath=ancestor::li[1]')), /Hidden from the homepage/)
    assert.match(await text(page.locator('main')), /1 hidden/)
    // Hiding every slide can't be saved.
    await page.getByRole('button', { name: 'Hide slide 1' }).click()
    await page.getByRole('button', { name: 'Hide slide 3' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    assert.match(await text(page.locator('main')), /Show at least one slide on the homepage/)
    assert.equal(api.requests((r) => r.path === '/api/admin/hero-carousel/draft').length, 0)
    // Show slide 1 again and publish with slide 2 hidden.
    await page.getByRole('button', { name: 'Show slide 1' }).click()
    await page.getByRole('button', { name: 'Publish changes' }).click()
    await until(async () => /Live and up to date/.test(await text(page.locator('main'))))
    assert.deepEqual(lastBody('PUT', '/api/admin/hero-carousel/draft').images.map((i) => i.hidden === true), [false, true, true])
    assert.match(await text(page.locator('main')), /The homepage now shows 1 slide\./)
    const home = await open('/')
    assert.equal(await slides(home.page).count(), 1)
    assert.equal(await home.page.locator(`${CAROUSEL} [data-hero-counter]`).count(), 0, 'no counter or arrows for a single slide')
    assert.deepEqual(errors, [])
  })

  test('admin: the preview shows desktop, tablet and phone layouts', async () => {
    api.setRole('admin')
    const { page, errors } = await open('/admin/hero-carousel')
    await hydrated(page, 'main input[type=file][multiple]')
    const preview = page.locator('[aria-label^="Preview of the hero carousel"]')
    const ratio = async () => { const b = await preview.locator('li').first().locator('div').first().boundingBox(); return Math.round((b.width / b.height) * 100) / 100 }
    assert.equal(await page.getByRole('button', { name: 'Desktop' }).getAttribute('aria-pressed'), 'true')
    assert.equal(await ratio(), 1.25)
    await page.getByRole('button', { name: 'Tablet' }).click()
    await until(async () => (await ratio()) === 1.78)
    assert.equal(await ratio(), 1.78)
    await page.getByRole('button', { name: 'Phone' }).click()
    await until(async () => (await ratio()) === 1.33)
    assert.equal(await ratio(), 1.33)
    // On the phone layout the text sits below the photo.
    const frame = await preview.locator('li').first().locator('div').first().boundingBox()
    const button = await preview.locator('li').first().getByRole('link').boundingBox()
    assert.ok(button.y >= frame.y + frame.height)
    // A click on a button in the preview doesn't leave the admin page.
    await preview.locator('li').first().getByRole('link').click()
    await page.waitForTimeout(300)
    assert.equal(new URL(page.url()).pathname, '/admin/hero-carousel')
    assert.deepEqual(errors, [])
  })

  test('admin: a change made elsewhere in the meantime is refused, not overwritten', async () => {
    api.setRole('admin')
    const { page } = await open('/admin/hero-carousel')
    await hydrated(page, 'main input[type=file][multiple]')
    // Someone else publishes first (version 0 → 1).
    api.otherAdminPublishesHero()
    await page.getByRole('button', { name: 'Move slide 2 up' }).click()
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
