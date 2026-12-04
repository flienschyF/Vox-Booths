// A shop's City must be a city. Sellers were entering a state name or its two-letter code ("North Carolina", "NC"),
// which then showed as "North Carolina, NC" on the booth and maker cards. The API refuses it on Open Your Shop and on
// shop settings; the forms apply the same rule so the seller is told before sending.
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { US_STATES, cityLooksLikeState } from '@voxbazaar/shared'

const src = (p: string) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8')

describe('cityLooksLikeState', () => {
  test('every US state name and code is refused', () => {
    for (const [code, name] of Object.entries(US_STATES)) {
      expect(cityLooksLikeState(code)).toBe(true)
      expect(cityLooksLikeState(name)).toBe(true)
    }
  })

  test('case and surrounding space do not help', () => {
    for (const value of ['nc', ' NC ', 'north carolina', 'NORTH CAROLINA', 'North   Carolina', 'tX', 'new york'])
      expect(cityLooksLikeState(value)).toBe(true)
  })

  test('a real city is accepted, including cities that share a name with a state', () => {
    // These are genuine city names and must stay allowed: the rule is about the whole field, not a word in it.
    // The rule matches the whole field, not a word in it, so these genuine city names stay allowed.
    for (const value of ['Asheville', 'Durham', 'New York City', 'Kansas City', 'Oklahoma City', 'Washington Heights',
      'Indianapolis', 'Charleston', 'Nevada City', 'Wyoming Township', 'Dakota Dunes'])
      expect(cityLooksLikeState(value)).toBe(false)
  })

  test('empty input is not this rule\'s problem', () => {
    for (const value of ['', '   ', null, undefined]) expect(cityLooksLikeState(value as any)).toBe(false)
  })

  test('the DC entry is refused in both its forms', () => {
    expect(cityLooksLikeState('DC')).toBe(true)
    expect(cityLooksLikeState('Washington, DC')).toBe(true)
  })

  /**
   * A documented consequence: a few real cities share a state's exact name, so a seller there has to be more
   * specific ("New York City", "Washington Heights"). That is the rule the owner asked for; this test records the
   * tradeoff so it is a decision and not a surprise.
   */
  test('a city whose name is exactly a state name is refused', () => {
    for (const value of ['New York', 'Washington', 'Wyoming']) expect(cityLooksLikeState(value)).toBe(true)
  })
})

describe('the API refuses it with a 422 field error', () => {
  const seller = src('apps/api/src/routes/seller.ts')

  // Open Your Shop posts to /api/seller/applications; shop settings is PUT /api/seller/shop.
  const apply = seller.slice(seller.indexOf("post('/api/seller/applications'"), seller.indexOf("get('/api/seller/dashboard'"))
  const update = seller.slice(seller.indexOf("put('/api/seller/shop'"), seller.indexOf("get('/api/seller/products'"))

  test('Open Your Shop validates the city', () => {
    expect(apply).toContain('cityLooksLikeState')
    expect(apply).toMatch(/field: 'city'/)
  })

  test('shop settings validates the city the same way', () => {
    expect(update).toContain('cityLooksLikeState')
    expect(update).toMatch(/field: 'city'/)
  })

  test('one shared message, so both routes and both forms say the same thing', () => {
    expect(src('packages/shared/src/index.ts')).toContain('export const CITY_NOT_STATE_MESSAGE')
    // Once in each route body, and no route spells its own wording.
    expect((apply.match(/CITY_NOT_STATE_MESSAGE/g) || []).length).toBe(1)
    expect((update.match(/CITY_NOT_STATE_MESSAGE/g) || []).length).toBe(1)
    expect(seller).not.toMatch(/message: 'Enter your city, not a state'/)
  })
})

describe('the forms apply the same rule before sending', () => {
  test('Open Your Shop and shop settings both check the city', () => {
    for (const file of ['apps/web/src/views/Sell.tsx', 'apps/web/src/seller/Booth.tsx']) {
      expect(src(file)).toContain('cityLooksLikeState')
      expect(src(file)).toContain('CITY_NOT_STATE_MESSAGE')
    }
  })
})

describe('existing rows are left alone', () => {
  test('no migration or UPDATE is introduced for this rule', () => {
    const seller = src('apps/api/src/routes/seller.ts')
    // The rule applies to new input only; nothing rewrites stored cities.
    expect(seller).not.toMatch(/update shops set city/i)
  })

  test('the seeded fixtures already satisfy the rule', () => {
    const fixtures = src('apps/api/db/fixtures.js')
    const cities = [...fixtures.matchAll(/city: '([^']*)'/g)].map((m) => m[1])
    expect(cities.length).toBeGreaterThan(0)
    expect(cities.filter(cityLooksLikeState)).toEqual([])
  })
})
