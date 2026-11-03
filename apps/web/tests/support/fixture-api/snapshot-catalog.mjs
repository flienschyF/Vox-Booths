// Regenerates catalog.json, the fixture API's synthetic catalog, from the dev seed (apps/api/db/fixtures.js).
// Run by hand only (from apps/web): node tests/support/fixture-api/snapshot-catalog.mjs
// The tests never import the seed: only shops, products, categories and states are copied (no accounts), and every image
// becomes an inline placeholder so the browser tests make no network requests.
import { writeFileSync } from 'node:fs'

const seed = await import(new URL('../../../../api/db/fixtures.js', import.meta.url).href)
const IMAGE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#E6EBF2"/></svg>')
const local = (v) => (typeof v === 'string' && /^https?:\/\//.test(v) ? IMAGE : v)
const catalog = {
  note: 'TEST FIXTURE ONLY. Synthetic catalog for the mock-backed web tests, copied from the dev seed by snapshot-catalog.mjs.',
  SHOPS: seed.SHOPS.map((s) => ({ ...s, logo: local(s.logo), cover: local(s.cover) })),
  PRODUCTS: seed.PRODUCTS.map((p) => ({ ...p, images: (p.images || []).map(local) })),
  CATEGORIES: seed.CATEGORIES.map((c) => ({ ...c, image: local(c.image) })),
  US_STATES: seed.US_STATES,
}
writeFileSync(new URL('./catalog.json', import.meta.url), JSON.stringify(catalog, null, 1) + '\n')
console.log(`catalog.json: ${catalog.SHOPS.length} shops, ${catalog.PRODUCTS.length} products, ${catalog.CATEGORIES.length} categories`)
