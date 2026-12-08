import { describe, expect, test } from 'bun:test'
import { HERO_CAROUSEL_DEFAULT, heroCounter, heroObjectPosition, heroSlide, heroSrcSet, isHeroCtaUrl, shownHeroSlides } from '@voxbazaar/shared'
import { hasUnpublishedChanges, heroCarouselState, parseCarouselImages } from '../src/lib/hero-carousel'

// Pure checks: no database, network or module mocks.
const rules = { publicUrl: 'https://api.voxbazaar.test', s3PublicBaseUrl: 'https://media.voxbazaar.test/m', allowlist: [] }
const own = (n: string) => `https://media.voxbazaar.test/m/staff/${n}.webp`
const upload = (n: string, width = 2400) => ({ url: own(n), width, height: width / 2, alt: `Photo ${n}`, variants: [{ url: own(n + '-800'), width: 800 }, { url: own(n + '-1200'), width: 1200 }] })
const fresh = heroCarouselState(undefined)
const parse = (v: unknown, s = fresh) => parseCarouselImages(v, s, rules)
const fields = (v: unknown, s = fresh) => parse(v, s).details.map((d) => d.field)

describe('heroCarouselState', () => {
  test('nothing stored yet: the three built-in slides, draft = published, version 0', () => {
    expect(fresh.version).toBe(0)
    expect(fresh.published.map((i) => i.url)).toEqual(HERO_CAROUSEL_DEFAULT.map((i) => i.url))
    expect(fresh.published).toHaveLength(3)
    expect(hasUnpublishedChanges(fresh)).toBe(false)
  })
  test('an unusable stored value falls back to the built-in slides', () => {
    for (const bad of [null, 'x', { version: 1 }, { version: 1, draft: [], published: [] }, { version: 'a', draft: [upload('a')], published: [upload('a')] }])
      expect(heroCarouselState(bad).version).toBe(0)
  })
  test('a stored value is used as it is, including slides saved before slides had text', () => {
    const s = heroCarouselState({ version: 3, draft: [upload('a'), upload('b')], published: [upload('a')], draftSavedAt: 'x', publishedAt: 'y' })
    expect(s.version).toBe(3); expect(hasUnpublishedChanges(s)).toBe(true)
    expect(s.published[0]).toEqual(upload('a'))
  })
})

describe('built-in slides', () => {
  test('each has a headline, a description and a button to a page on the site', () => {
    expect(HERO_CAROUSEL_DEFAULT.map((s) => s.headline)).toEqual(['Next Bazaar Day', 'Every maker has a story.', 'Your Business. Your Booth. Your Marketplace.'])
    expect(HERO_CAROUSEL_DEFAULT.map((s) => s.cta)).toEqual([{ label: 'Explore the booths', url: '/makers' }, { label: 'Meet the Makers', url: '/makers' }, { label: 'Open Your Shop', url: '/sell' }])
    for (const s of HERO_CAROUSEL_DEFAULT) { expect(s.description).toBeTruthy(); expect(s.focal).toBeUndefined() }
  })
  test('saving them unchanged is not an unpublished change', () => {
    const r = parse(HERO_CAROUSEL_DEFAULT)
    expect(r.details).toEqual([])
    expect(hasUnpublishedChanges({ ...fresh, draft: r.images! })).toBe(false)
  })
})

describe('parseCarouselImages', () => {
  test('accepts the built-in photos, keeping their stored sizes whatever the request says', () => {
    const r = parse(HERO_CAROUSEL_DEFAULT.map((i) => ({ ...i, width: 1, height: 1, variants: [] })))
    expect(r.details).toEqual([]); expect(r.images).toEqual(HERO_CAROUSEL_DEFAULT)
  })
  test('accepts own uploads in the given order, with their alt text trimmed', () => {
    const r = parse([{ ...upload('b'), alt: '  Booth   at night ' }, HERO_CAROUSEL_DEFAULT[0]])
    expect(r.details).toEqual([])
    expect(r.images!.map((i) => i.url)).toEqual([own('b'), HERO_CAROUSEL_DEFAULT[0]!.url])
    expect(r.images![0]!.alt).toBe('Booth at night')
  })
  test.each([
    [[], 'images'],
    [Array.from({ length: 7 }, (_, i) => upload(String(i))), 'images'],
    ['nope', 'images'],
    [[{ ...upload('a'), url: 'https://evil.example/a.jpg' }], 'images.0'],
    [[{ ...upload('a'), alt: ' ' }], 'images.0.alt'],
    [[{ ...upload('a'), alt: 'x'.repeat(201) }], 'images.0.alt'],
    [[upload('a', 1000)], 'images.0'],
    [[{ ...upload('a'), width: undefined }], 'images.0'],
    [[{ ...upload('a'), variants: [{ url: own('v'), width: 2400 }] }], 'images.0'],
    [[{ ...upload('a'), variants: [{ url: 'https://evil.example/v.jpg', width: 800 }] }], 'images.0'],
    [[upload('a'), upload('a')], 'images'],
    [[null], 'images.0'],
  ])('refuses %p (%s)', (value, field) => { expect(fields(value)).toContain(field) })
  test('an image already in the draft stays allowed even if it would not pass as new', () => {
    const legacy = { url: 'https://old.example/legacy.jpg', width: 1000, height: 500, alt: 'Legacy', variants: [] }
    const s = heroCarouselState({ version: 1, draft: [legacy], published: [legacy] })
    expect(parse([legacy], s).details).toEqual([])
  })
})

describe('slide text and button', () => {
  test('headline, description and button are stored trimmed, in the stored field order', () => {
    const r = parse([{ ...upload('a'), headline: '  Made   by hand ', description: 'Small batch\nceramics.', cta: { label: ' Shop ceramics ', url: ' /products?category=ceramics ' } }])
    expect(r.details).toEqual([])
    expect(r.images![0]).toEqual({ ...upload('a'), headline: 'Made by hand', description: 'Small batch ceramics.', cta: { label: 'Shop ceramics', url: '/products?category=ceramics' } })
    expect(Object.keys(r.images![0]!)).toEqual(['url', 'width', 'height', 'alt', 'variants', 'headline', 'description', 'cta'])
  })
  test('every text field is optional; empty ones are left out', () => {
    const r = parse([{ ...upload('a'), headline: ' ', description: '', cta: { label: '', url: '' } }, { ...upload('b'), headline: null, cta: null }])
    expect(r.details).toEqual([])
    for (const s of r.images!) for (const k of ['headline', 'description', 'cta', 'focal']) expect(k in s).toBe(false)
  })
  test.each([
    [{ headline: 'x'.repeat(81) }, 'images.0.headline'],
    [{ headline: 5 }, 'images.0.headline'],
    [{ description: 'x'.repeat(201) }, 'images.0.description'],
    [{ cta: { label: 'Shop now', url: '' } }, 'images.0.cta.url'],
    [{ cta: { label: '', url: '/makers' } }, 'images.0.cta.label'],
    [{ cta: { label: 'x'.repeat(33), url: '/makers' } }, 'images.0.cta.label'],
    [{ cta: { label: 'Go', url: 'javascript:alert(1)' } }, 'images.0.cta.url'],
    [{ cta: { label: 'Go', url: '//evil.example/x' } }, 'images.0.cta.url'],
    [{ cta: { label: 'Go', url: 42 } }, 'images.0.cta.url'],
    [{ cta: 'Shop now' }, 'images.0.cta'],
  ])('refuses %p (%s)', (extra, field) => { expect(fields([{ ...upload('a'), ...extra }])).toContain(field) })
})

describe('isHeroCtaUrl', () => {
  test.each(['/makers', '/products?tags=personalized', '/#founding', '/shop/clay-and-co', 'https://voxbazaar.com/sell', 'https://example.com/a?b=c#d'])('accepts %s', (u) => { expect(isHeroCtaUrl(u)).toBe(true) })
  test.each(['', 'makers', 'http://example.com', 'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '//evil.example', '/\\evil.example', '/\tevil', ' /makers', '/ma kers',
    'https://user:pw@example.com', 'https://', 'mailto:hello@voxbazaar.com', '/' + 'x'.repeat(300)])('refuses %p', (u) => { expect(isHeroCtaUrl(u)).toBe(false) })
})

describe('focal point', () => {
  test('stored as whole percent; the centre is left out', () => {
    const r = parse([{ ...upload('a'), focal: { x: 30.4, y: 71.6 } }, { ...upload('b'), focal: { x: 50, y: 50 } }])
    expect(r.details).toEqual([])
    expect(r.images![0]!.focal).toEqual({ x: 30, y: 72 })
    expect('focal' in r.images![1]!).toBe(false)
    expect(heroObjectPosition(r.images![0]!)).toBe('30% 72%')
    expect(heroObjectPosition(r.images![1]!)).toBe('50% 50%')
  })
  test.each([{ x: -1, y: 50 }, { x: 50, y: 101 }, { x: '50', y: 50 }, { x: Number.NaN, y: 1 }, 'center'])('refuses %p', (focal) => {
    expect(fields([{ ...upload('a'), focal }])).toContain('images.0.focal')
  })
})

describe('hidden slides and size limits', () => {
  test('a slide can be hidden; it is stored with hidden: true and left out of the homepage list', () => {
    const r = parse([upload('a'), { ...upload('b'), hidden: true }])
    expect(r.details).toEqual([])
    expect(r.images!.map((i) => i.hidden === true)).toEqual([false, true])
    expect('hidden' in r.images![0]!).toBe(false)
    expect(shownHeroSlides(r.images!).map((i) => i.url)).toEqual([own('a')])
  })
  test('at least one slide must stay shown', () => {
    expect(fields([{ ...upload('a'), hidden: true }])).toContain('images')
    expect(fields(HERO_CAROUSEL_DEFAULT.map((i) => ({ ...i, hidden: true })))).toContain('images')
  })
  test('hidden must be true or false', () => { expect(fields([upload('a'), { ...upload('b'), hidden: 'yes' }])).toContain('images.1') })
  test('a new photo wider than 2400 px is refused; the built-in ones and stored ones keep their size', () => {
    expect(fields([upload('a', 4000)])).toContain('images.0')
    expect(parse([upload('a', 2400)]).details).toEqual([])
    const big = { url: own('big'), width: 3000, height: 1500, alt: 'Stored before the limit', variants: [] }
    expect(parse([big], heroCarouselState({ version: 2, draft: [big], published: [big] })).details).toEqual([])
  })
})

describe('helpers', () => {
  test('heroSrcSet: narrowest first, undefined for one size', () => {
    expect(heroSrcSet(upload('a'))).toBe(`${own('a-800')} 800w, ${own('a-1200')} 1200w, ${own('a')} 2400w`)
    expect(heroSrcSet({ ...upload('a'), variants: [] })).toBeUndefined()
  })
  test('heroCounter: two digits', () => {
    expect(heroCounter(0, 2)).toBe('01 / 02')
    expect(heroCounter(1, 2)).toBe('02 / 02')
    expect(heroCounter(5, 6)).toBe('06 / 06')
  })
  test('heroSlide: an edit that changes nothing gives the same stored form', () => {
    const a = heroSlide({ ...upload('a'), headline: 'Hi', focal: { x: 50, y: 50 }, cta: { label: 'Go', url: '/makers' } })
    const b = heroSlide({ ...upload('a'), headline: ' Hi ', description: '', cta: { label: ' Go', url: '/makers ' } })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })
})
