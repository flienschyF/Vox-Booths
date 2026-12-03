import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { DEFAULT_SETTINGS } from '../src/lib/settings-defaults'

// Imported only in the child process (admin-cms.test.ts). A fake database holds one shop, one listing, one category
// and the settings rows; requests go through the real router, auth and permission checks.
const config: any = {}
const users = new Map<string, any>()
const settings = new Map<string, unknown>()
const writes: { text: string; values: any[] }[] = []
const OWN = 'http://api.test/uploads/'
let product: any, category: any

const user = (id: string, role: string, staffRole: string | null = null, shopId: string | null = null) =>
  ({ id, email: id + '@example.test', role, staff_role: staffRole, shop_id: shopId, full_name: id, status: 'active' })
const productRow = () => ({ id: 'prd_1', slug: 'mug', shop_id: 'shp_1', title: 'Speckled Mug', category: 'kitchen-dining', description: '', materials: '',
  price_cents: 3200, sale_price_cents: null, stock: 4, tags: ['handmade'], images: ['/images/products/mug.webp', OWN + 'shp_1/m_old.webp'], video_url: '',
  variants: null, personalization: null, processing_days: null, weight_oz: null, dimensions: '', status: 'published', moderation_reason: '', featured: false,
  rating_avg: null, rating_count: 0, created_at: '2026-11-01T00:00:00.000Z', updated_at: '2026-11-01T00:00:00.000Z' })

const sql: any = (strings: TemplateStringsArray | string[], ...values: any[]) => {
  if (!Array.isArray(strings) || !('raw' in (strings as any))) return { fragment: 'list' }
  const text = strings.join('?').replace(/\s+/g, ' ').trim()
  const done = (rows: any[]) => Promise.resolve(rows)
  if (text.startsWith('select auth_session_active(')) return done([{ active: values[1] === 'fixture-session' && users.has(values[0]) }])
  if (text.startsWith('select * from users where id =')) return done(users.has(values[0]) ? [users.get(values[0])] : [])
  if (text.startsWith('select p.*, u.email as owner_email from products p')) return done(values[0] === product.id ? [{ ...product, owner_email: 'maker@example.test' }] : [])
  if (text.startsWith('select * from products where id =')) return done([product])
  if (text.startsWith('update products set images =')) { writes.push({ text, values }); product = { ...product, images: values[0] }; return done([]) }
  if (text.startsWith('select 1 from categories where slug =')) return done(values[0] === category.slug ? [{}] : [])
  if (text.startsWith('select coalesce(max(position)')) return done([{ n: 1 }])
  if (text.startsWith('insert into categories')) { writes.push({ text, values }); return done([]) }
  if (text.startsWith('select * from categories where slug =')) return done(values[0] === category.slug ? [category] : [])
  if (text.startsWith('update categories set')) { writes.push({ text, values }); category = { ...category, image: values[1] }; return done([category]) }
  if (text.startsWith('insert into settings')) { writes.push({ text, values }); settings.set(values[0], JSON.parse(values[1])); return done([]) }
  if (text.startsWith('select ? from shops s')) return done([]) // /api/home featured shops: none in this fixture
  if (text.startsWith('select ') || text.startsWith('update ') || text.startsWith('insert ') || text.startsWith('delete ')) throw new Error(`Unexpected fixture SQL: ${text}`)
  return { fragment: text } // SQL fragments the routes build at import time
}
sql.begin = async () => { throw new Error('No transaction expected') }
sql.unsafe = () => { throw new Error('Raw SQL is forbidden in this suite') }

const audit = mock(async (_actor: string, _action: string) => {})
const sendMail = mock(async () => {})
const forbiddenExternal = mock(async () => { throw new Error('External calls are forbidden in this suite') })
const getSettings = async () => { const out: any = structuredClone(DEFAULT_SETTINGS); for (const [k, v] of settings) out[k] = structuredClone(v); return out }
mock.module('../src/lib/env', () => ({ env: config }))
mock.module('../src/lib/db', () => ({ sql, uid: (p: string) => `${p}_fixture`, audit, getSettings, DEFAULT_SETTINGS, textArray: (v: unknown) => v, j: (v: unknown) => v }))
mock.module('../src/lib/connect-onboarding', () => ({ startConnectOnboarding: forbiddenExternal }))
mock.module('../src/lib/services', () => ({
  stripe: forbiddenExternal, stripeEnabled: () => false, sendMail, mailLayout: (_t: string, body: string) => body,
  storeFile: forbiddenExternal, verifyStripeSignature: forbiddenExternal, UPLOAD_DIR: '',
}))
globalThis.fetch = forbiddenExternal as unknown as typeof fetch
const { handle } = await import('../src/index')
const { signAccess } = await import('../src/lib/auth')

beforeEach(() => {
  for (const key of Object.keys(config)) delete config[key]
  Object.assign(config, { jwtSecret: crypto.randomUUID(), accessTtlSec: 900, refreshTtlSec: 3600, corsOrigins: ['http://test'], webUrl: 'http://test',
    publicUrl: 'http://api.test', mediaUrlAllowlist: [], cookieSameSite: 'Lax', nodeEnv: 'test' })
  users.clear(); settings.clear(); writes.length = 0; audit.mockClear(); sendMail.mockClear()
  for (const [id, staffRole] of [['super', 'super_admin'], ['moderator', 'moderator'], ['support', 'support']] as const) users.set(id, user(id, 'admin', staffRole))
  users.set('seller', user('seller', 'seller', null, 'shp_1')); users.set('buyer', user('buyer', 'buyer'))
  product = productRow(); category = { slug: 'kitchen-dining', name: 'Kitchen & Dining', image: '', position: 0, active: true }
})
async function call(method: string, path: string, userId?: string, body?: unknown) {
  const headers: Record<string, string> = {}
  if (userId) headers.Authorization = 'Bearer ' + await signAccess(userId, 'fixture-session')
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await handle(new Request('http://api.test' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }))
  return { status: res.status, json: await res.json() as any }
}
const fields = (json: any) => (json.error?.details || []).map((d: any) => d.field)

describe('who may change site content', () => {
  test.each([
    ['PATCH', '/api/admin/products/prd_1', { images: [] }], ['PUT', '/api/admin/settings', { homeHero: {} }],
    ['PATCH', '/api/admin/categories/kitchen-dining', { image: '' }], ['POST', '/api/admin/categories', { name: 'Glass' }],
  ])('%s %s: signed out 401, buyer/seller/support 403, nothing written', async (method, path, body) => {
    expect((await call(method, path, undefined, body)).status).toBe(401)
    for (const who of ['buyer', 'seller', 'support']) expect((await call(method, path, who, body)).status).toBe(403)
    expect(writes).toEqual([]); expect(audit).not.toHaveBeenCalled()
  })
  test('moderators may change listing photos but not the home page or categories', async () => {
    expect((await call('PATCH', '/api/admin/products/prd_1', 'moderator', { images: [] })).status).toBe(200)
    expect((await call('PUT', '/api/admin/settings', 'moderator', { homeHero: {} })).status).toBe(403)
    expect((await call('PATCH', '/api/admin/categories/kitchen-dining', 'moderator', { image: '' })).status).toBe(403)
  })
})

describe('PATCH /api/admin/products/:id with images', () => {
  test('replace, reorder and delete: saved, audited, and the seller is told', async () => {
    const next = [OWN + 'staff_m_new.webp', '/images/products/mug.webp']
    const res = await call('PATCH', '/api/admin/products/prd_1', 'super', { images: next })
    expect(res.status).toBe(200); expect(res.json.data.images).toEqual(next)
    expect(writes).toHaveLength(1); expect(writes[0].values[0]).toEqual(next)
    expect(audit.mock.calls[0][1]).toBe('Product Speckled Mug → updated · photos 2 → 2')
    expect(sendMail).toHaveBeenCalledTimes(1); expect((sendMail.mock.calls[0] as any)[0]).toBe('maker@example.test')
  })
  test('the only photo can be removed (the listing then shows the placeholder)', async () => {
    const res = await call('PATCH', '/api/admin/products/prd_1', 'super', { images: [] })
    expect(res.status).toBe(200); expect(res.json.data.images).toEqual([])
    expect(audit.mock.calls[0][1]).toContain('photos 2 → 0')
  })
  test.each([
    ['a link to another site', ['https://evil.example/x.jpg']], ['a script URL', ['javascript:alert(1)']], ['not a list', 'x'],
    ['more than 8 photos', Array.from({ length: 9 }, (_, i) => `${OWN}staff_m_${i}.webp`)],
  ])('refuses %s with 422 and writes nothing', async (_what, images) => {
    const res = await call('PATCH', '/api/admin/products/prd_1', 'super', { images })
    expect(res.status).toBe(422); expect(fields(res.json)).toContain('images')
    expect(writes).toEqual([]); expect(sendMail).not.toHaveBeenCalled(); expect(audit).not.toHaveBeenCalled()
  })
  test('duplicates and blanks are dropped', async () => {
    const res = await call('PATCH', '/api/admin/products/prd_1', 'super', { images: [OWN + 'staff_am_1.webp', ' ', OWN + 'staff_am_1.webp'] })
    expect(res.status).toBe(200); expect(res.json.data.images).toEqual([OWN + 'staff_am_1.webp'])
  })
  test('an unknown listing is 404', async () => {
    expect((await call('PATCH', '/api/admin/products/nope', 'super', { images: [] })).status).toBe(404)
  })
})

describe('home page hero and tiles (settings)', () => {
  const hero = { desktopImage: OWN + 'staff_m_hero.webp', mobileImage: OWN + 'staff_m_hero_phone.webp', imageAlt: 'Maker glazing a bowl at a wheel', focalX: 70, focalY: 40,
    title: 'Holiday makers market', subtitle: 'Gifts from makers near you.', ctaText: 'Shop gifts', ctaUrl: '/products?tags=personalized' }
  test('saved, then served on /api/home without the previous photos', async () => {
    expect((await call('PUT', '/api/admin/settings', 'super', { homeHero: hero })).status).toBe(200)
    expect(audit.mock.calls[0][1]).toBe('Settings updated: homeHero')
    const home = await call('GET', '/api/home')
    // /api/home also reads featured listings; with none configured, only the hero matters here.
    expect(home.json.data.hero).toEqual(hero)
  })
  test('replacing a photo keeps the old one for "Restore previous"; restoring it is accepted', async () => {
    await call('PUT', '/api/admin/settings', 'super', { homeHero: hero })
    const replaced = await call('PUT', '/api/admin/settings', 'super', { homeHero: { ...hero, desktopImage: OWN + 'staff_m_hero2.webp' } })
    expect(replaced.json.data.homeHero.previousDesktopImage).toBe(hero.desktopImage)
    const restored = await call('PUT', '/api/admin/settings', 'super', { homeHero: { ...hero, desktopImage: hero.desktopImage } })
    expect(restored.status).toBe(200); expect(restored.json.data.homeHero.desktopImage).toBe(hero.desktopImage)
    expect(restored.json.data.homeHero.previousDesktopImage).toBe(OWN + 'staff_m_hero2.webp')
  })
  test('previous photos can not be set from outside', async () => {
    const res = await call('PUT', '/api/admin/settings', 'super', { homeHero: { ...hero, previousDesktopImage: 'https://evil.example/x.jpg' } })
    expect(res.json.data.homeHero.previousDesktopImage).toBe('')
  })
  test('empty values (built-in defaults) are valid', async () => {
    expect((await call('PUT', '/api/admin/settings', 'super', { homeHero: {}, homeTiles: {} })).status).toBe(200)
  })
  test.each([
    ['desktopImage', { desktopImage: 'https://evil.example/x.jpg' }], ['mobileImage', { mobileImage: 'data:image/png;base64,AAAA' }],
    ['desktopImage', { desktopImage: '' }], ['imageAlt', { imageAlt: '' }], ['imageAlt', { imageAlt: 'x'.repeat(141) }], ['focalX', { focalX: 101 }], ['focalY', { focalY: 2.5 }], ['title', { title: 'x'.repeat(91) }],
    ['ctaUrl', { ctaUrl: 'https://evil.example', ctaText: 'Go' }], ['ctaUrl', { ctaUrl: '//evil.example', ctaText: 'Go' }], ['ctaUrl', { ctaUrl: '', ctaText: 'Go' }],
  ])('refuses a bad %s with 422 and writes nothing', async (field, patch) => {
    const res = await call('PUT', '/api/admin/settings', 'super', { homeHero: { ...hero, ...patch } })
    expect(res.status).toBe(422); expect(fields(res.json)).toContain(field); expect(writes).toEqual([])
  })
  test('the Personalized Gifts tile takes an uploaded photo only', async () => {
    expect((await call('PUT', '/api/admin/settings', 'super', { homeTiles: { personalizedGiftsImage: OWN + 'staff_m_gift.webp' } })).status).toBe(200)
    expect((await call('GET', '/api/home')).json.data.tiles).toEqual({ personalizedGiftsImage: OWN + 'staff_m_gift.webp' })
    expect((await call('PUT', '/api/admin/settings', 'super', { homeTiles: { personalizedGiftsImage: 'https://evil.example/x.jpg' } })).status).toBe(422)
  })
})

describe('category photos', () => {
  test('an uploaded photo is saved and audited; an outside link is refused', async () => {
    const ok = await call('PATCH', '/api/admin/categories/kitchen-dining', 'super', { image: OWN + 'staff_m_cat.webp' })
    expect(ok.status).toBe(200); expect(ok.json.data.image).toBe(OWN + 'staff_m_cat.webp')
    writes.length = 0
    const bad = await call('PATCH', '/api/admin/categories/kitchen-dining', 'super', { image: 'https://evil.example/x.jpg' })
    expect(bad.status).toBe(422); expect(fields(bad.json)).toEqual(['image']); expect(writes).toEqual([])
    expect((await call('POST', '/api/admin/categories', 'super', { name: 'Glass', image: 'https://evil.example/x.jpg' })).status).toBe(422)
  })
  test('removing the photo (empty) is allowed', async () => {
    category.image = OWN + 'staff_m_cat.webp'
    const res = await call('PATCH', '/api/admin/categories/kitchen-dining', 'super', { image: '' })
    expect(res.status).toBe(200); expect(res.json.data.image).toBe('')
  })
})
