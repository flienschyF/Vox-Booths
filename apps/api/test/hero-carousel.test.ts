import { describe, expect, test } from 'bun:test'
import { HERO_CAROUSEL_DEFAULT, heroSrcSet, shownHeroImages } from '@voxbazaar/shared'
import { hasUnpublishedChanges, heroCarouselState, parseCarouselImages } from '../src/lib/hero-carousel'

// Pure checks: no database, network or module mocks.
const rules = { publicUrl: 'https://api.voxbooths.test', s3PublicBaseUrl: 'https://media.voxbooths.test/m', allowlist: [] }
const own = (n: string) => `https://media.voxbooths.test/m/staff/${n}.webp`
const upload = (n: string, width = 2400) => ({ url: own(n), width, height: width / 2, alt: `Photo ${n}`, variants: [{ url: own(n + '-800'), width: 800 }, { url: own(n + '-1200'), width: 1200 }] })
const fresh = heroCarouselState(undefined)
const fields = (v: unknown, s = fresh) => parseCarouselImages(v, s, rules).details.map((d) => d.field)

describe('heroCarouselState', () => {
  test('nothing stored yet: the two built-in VoxBooths photos, draft = published, version 0', () => {
    expect(fresh.version).toBe(0)
    expect(fresh.published.map((i) => i.url)).toEqual(HERO_CAROUSEL_DEFAULT.map((i) => i.url))
    expect(fresh.published).toHaveLength(2)
    expect(hasUnpublishedChanges(fresh)).toBe(false)
  })
  test('an unusable stored value falls back to the built-in photos', () => {
    for (const bad of [null, 'x', { version: 1 }, { version: 1, draft: [], published: [] }, { version: 'a', draft: [upload('a')], published: [upload('a')] }])
      expect(heroCarouselState(bad).version).toBe(0)
  })
  test('a stored value is used as it is', () => {
    const s = heroCarouselState({ version: 3, draft: [upload('a'), upload('b')], published: [upload('a')], draftSavedAt: 'x', publishedAt: 'y' })
    expect(s.version).toBe(3); expect(hasUnpublishedChanges(s)).toBe(true)
  })
})

describe('parseCarouselImages', () => {
  test('accepts the built-in photos, keeping their stored sizes whatever the request says', () => {
    const r = parseCarouselImages(HERO_CAROUSEL_DEFAULT.map((i) => ({ url: i.url, width: 1, height: 1, alt: i.alt, variants: [] })), fresh, rules)
    expect(r.details).toEqual([]); expect(r.images).toEqual(HERO_CAROUSEL_DEFAULT)
  })
  test('accepts own uploads in the given order, with their alt text trimmed', () => {
    const r = parseCarouselImages([{ ...upload('b'), alt: '  Booth   at night ' }, HERO_CAROUSEL_DEFAULT[0]], fresh, rules)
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
    expect(parseCarouselImages([legacy], s, rules).details).toEqual([])
  })
})

describe('hidden photos and size limits', () => {
  test('a photo can be hidden; it is stored with hidden: true and left out of the homepage list', () => {
    const r = parseCarouselImages([upload('a'), { ...upload('b'), hidden: true }], fresh, rules)
    expect(r.details).toEqual([])
    expect(r.images!.map((i) => i.hidden === true)).toEqual([false, true])
    expect('hidden' in r.images![0]!).toBe(false)
    expect(shownHeroImages(r.images!).map((i) => i.url)).toEqual([own('a')])
  })
  test('at least one photo must stay shown', () => {
    expect(fields([{ ...upload('a'), hidden: true }])).toContain('images')
    expect(fields(HERO_CAROUSEL_DEFAULT.map((i) => ({ ...i, hidden: true })))).toContain('images')
  })
  test('hidden must be true or false', () => { expect(fields([upload('a'), { ...upload('b'), hidden: 'yes' }])).toContain('images.1') })
  test('a new photo wider than 2400 px is refused; the built-in ones and stored ones keep their size', () => {
    expect(fields([upload('a', 4000)])).toContain('images.0')
    expect(parseCarouselImages([upload('a', 2400)], fresh, rules).details).toEqual([])
    const big = { url: own('big'), width: 3000, height: 1500, alt: 'Stored before the limit', variants: [] }
    expect(parseCarouselImages([big], heroCarouselState({ version: 2, draft: [big], published: [big] }), rules).details).toEqual([])
  })
})

describe('heroSrcSet', () => {
  test('narrowest first, undefined for one size', () => {
    expect(heroSrcSet(upload('a'))).toBe(`${own('a-800')} 800w, ${own('a-1200')} 1200w, ${own('a')} 2400w`)
    expect(heroSrcSet({ ...upload('a'), variants: [] })).toBeUndefined()
  })
})
