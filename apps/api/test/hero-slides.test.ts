import { describe, expect, test } from 'bun:test'
import { isHeroButtonUrl, HERO_SLIDE_LIMITS } from '@voxbazaar/shared'
import { parseHeroSlide, parseSlideOrder, toHeroSlide, type HeroSlideRow } from '../src/lib/hero-slides'

// Pure checks: no database, network or module mocks.
const rules = { publicUrl: 'https://api.voxbazaar.test', s3PublicBaseUrl: 'https://media.voxbazaar.test/m', allowlist: [] }
const own = (n: string) => `https://media.voxbazaar.test/m/staff/${n}.webp`
const image = { url: own('h'), width: 2400, height: 1200, alt: 'Gift boxes on a market table', variants: [{ url: own('h9'), width: 900 }, { url: own('h14'), width: 1400 }] }
const fresh = { image, label: 'Holiday Market', title: 'Gifts from local makers', body: 'Order by Dec 15 for delivery before Christmas.', button: { label: 'Shop gifts', url: '/products?tags=gifts' }, active: true }
const fields = (body: any, current: HeroSlideRow | null = null) => parseHeroSlide(body, current, rules).details.map((d) => d.field)

describe('parseHeroSlide: a new slide', () => {
  test('accepts a complete slide and normalizes whitespace', () => {
    const r = parseHeroSlide({ ...fresh, title: '  Gifts   from local makers ' }, null, rules)
    expect(r.details).toEqual([])
    expect(r.row).toEqual({ active: true, image_url: own('h'), image_width: 2400, image_height: 1200, image_variants: image.variants, image_alt: image.alt,
      label: 'Holiday Market', title: 'Gifts from local makers', body: fresh.body, button_label: 'Shop gifts', button_url: '/products?tags=gifts' })
  })
  test('starts hidden unless asked, and the button is optional', () => {
    const r = parseHeroSlide({ image, title: 'Meet the makers' }, null, rules)
    expect(r.row).toMatchObject({ active: false, button_label: '', button_url: '', label: '', body: '' })
  })
  test.each([
    [{ ...fresh, image: { ...image, alt: '  ' } }, 'alt'],
    [{ ...fresh, image: { ...image, alt: 'x'.repeat(201) } }, 'alt'],
    [{ ...fresh, image: { ...image, url: 'https://evil.example/a.jpg' } }, 'image'],
    [{ ...fresh, image: { ...image, width: 1000 } }, 'image'],
    [{ ...fresh, image: { ...image, variants: [{ url: own('v'), width: 2400 }] } }, 'image'],
    [{ ...fresh, image: undefined }, 'image'],
    [{ ...fresh, title: '' }, 'title'],
    [{ ...fresh, title: 'x'.repeat(81) }, 'title'],
    [{ ...fresh, label: 'x'.repeat(41) }, 'label'],
    [{ ...fresh, body: 'x'.repeat(201) }, 'body'],
    [{ ...fresh, button: { label: 'Shop', url: '' } }, 'buttonUrl'],
    [{ ...fresh, button: { label: '', url: '/products' } }, 'buttonLabel'],
    [{ ...fresh, button: { label: 'Shop', url: 'javascript:alert(1)' } }, 'buttonUrl'],
    [{ ...fresh, button: { label: 'Shop', url: '//evil.example' } }, 'buttonUrl'],
    [{ ...fresh, button: { label: 'Shop', url: 'http://evil.example' } }, 'buttonUrl'],
    [{ ...fresh, active: 'yes' }, 'active'],
  ])('refuses %p (%s)', (body, field) => { expect(fields(body)).toContain(field) })
})

describe('parseHeroSlide: an edit', () => {
  const current: HeroSlideRow = { active: true, image_url: 'https://old.example/legacy.jpg', image_width: 1800, image_height: 900, image_variants: [], image_alt: 'Old',
    label: '', title: 'Old title', body: '', button_label: 'Shop', button_url: '/products' }
  test('keeps fields that are not sent, including an image that would not be accepted as new', () => {
    const r = parseHeroSlide({ title: 'New title' }, current, rules)
    expect(r.details).toEqual([]); expect(r.row).toEqual({ ...current, title: 'New title' })
  })
  test('hides a slide and removes its button', () => {
    expect(parseHeroSlide({ active: false, button: null }, current, rules).row).toMatchObject({ active: false, button_label: '', button_url: '' })
  })
  test('a new image must be our own upload; its alt may come with it', () => {
    expect(parseHeroSlide({ image: { ...image, alt: 'New photo' } }, current, rules).row).toMatchObject({ image_url: own('h'), image_alt: 'New photo', image_variants: image.variants })
    expect(fields({ image: { ...image, url: 'https://evil.example/x.jpg' } }, current)).toContain('image')
  })
  test('alt can be changed on its own and is still required', () => {
    expect(parseHeroSlide({ alt: 'Better description' }, current, rules).row?.image_alt).toBe('Better description')
    expect(fields({ alt: '' }, current)).toContain('alt')
  })
})

describe('parseSlideOrder', () => {
  test('every id exactly once', () => {
    expect(parseSlideOrder(['b', 'a'], ['a', 'b']).ids).toEqual(['b', 'a'])
    for (const bad of [['a'], ['a', 'a'], ['a', 'c'], 'a,b', null]) expect(parseSlideOrder(bad, ['a', 'b']).ids).toBeNull()
  })
})

describe('shared rules', () => {
  test.each(['/products?tags=gifts', '/', '/events/holiday-market', 'https://voxlumedia.com/news'])('%s is a valid button link', (u) => { expect(isHeroButtonUrl(u)).toBe(true) })
  test.each(['//evil.example', 'http://x.example', 'javascript:alert(1)', 'products', 'https:///x', ''])('%s is refused', (u) => { expect(isHeroButtonUrl(u)).toBe(false) })
  test('limits match the 0017 draft constraints', async () => {
    const draft = await Bun.file(new URL('../../../docs/database/proposals/hero-slides/0017_hero_slides.sql.draft.txt', import.meta.url)).text()
    for (const [col, max] of [['label', HERO_SLIDE_LIMITS.label], ['body', HERO_SLIDE_LIMITS.body], ['button_label', HERO_SLIDE_LIMITS.buttonLabel], ['button_url', HERO_SLIDE_LIMITS.buttonUrl]] as const)
      expect(draft).toContain(`CHECK (length(${col}) <= ${max})`)
    expect(draft).toContain(`length(btrim(title)) BETWEEN 1 AND ${HERO_SLIDE_LIMITS.title}`)
    expect(draft).toContain(`length(btrim(image_alt)) BETWEEN 1 AND ${HERO_SLIDE_LIMITS.alt}`)
  })
  test('toHeroSlide maps a row', () => {
    expect(toHeroSlide({ id: 'hsl_1', position: 0, active: true, image_url: 'u', image_width: 2, image_height: 1, image_variants: [], image_alt: 'a', label: '', title: 't', body: '', button_label: '', button_url: '', updated_at: new Date('2026-12-04T00:00:00Z') }))
      .toEqual({ id: 'hsl_1', position: 0, active: true, image: { url: 'u', width: 2, height: 1, alt: 'a', variants: [] }, label: '', title: 't', body: '', button: null, updatedAt: '2026-12-04T00:00:00.000Z' })
  })
})
