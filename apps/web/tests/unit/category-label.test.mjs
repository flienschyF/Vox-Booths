// Category labels. The live site showed a raw slug ("kitchen-dining") wherever a category was not found in the
// list the API had loaded — admin/Listings fell back to the slug itself, and three screens kept their own copy of
// the lookup. One shared helper now resolves every label, and never renders a slug.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CATEGORIES, categoryLabel } from '@voxbazaar/shared'

const src = (p) => readFileSync(new URL('../../src/' + p, import.meta.url), 'utf8')

test('the canonical list carries the marketplace categories with their display names', () => {
  const bySlug = Object.fromEntries(CATEGORIES.map((c) => [c.slug, c.name]))
  assert.equal(bySlug['kitchen-dining'], 'Kitchen & Dining')
  assert.equal(bySlug['home-living'], 'Home & Living')
  assert.equal(bySlug['jewelry-accessories'], 'Jewelry & Accessories')
  assert.equal(bySlug['art-decor'], 'Art & Decor')
  for (const c of CATEGORIES) {
    assert.match(c.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, c.slug)
    assert.doesNotMatch(c.name, /-/, c.name)
  }
})

test('a known slug resolves to its display name', () => {
  assert.equal(categoryLabel('kitchen-dining'), 'Kitchen & Dining')
  assert.equal(categoryLabel('art-decor'), 'Art & Decor')
})

test('an unknown slug is title-cased, never rendered raw', () => {
  assert.equal(categoryLabel('personalized-gifts'), 'Personalized Gifts')
  assert.equal(categoryLabel('bath-and-body'), 'Bath And Body')
  assert.equal(categoryLabel('ceramics'), 'Ceramics')
  // Whatever comes back, a hyphenated slug never reaches the screen.
  for (const slug of ['kitchen-dining', 'personalized-gifts', 'some-new-thing', 'a-b-c'])
    assert.doesNotMatch(categoryLabel(slug), /-/, slug)
})

test('free text a seller typed is left alone', () => {
  // shops.category is free text ("Ceramics", "Leather goods"), not a slug.
  assert.equal(categoryLabel('Leather goods'), 'Leather goods')
  assert.equal(categoryLabel('Ceramics'), 'Ceramics')
})

test('nothing in, nothing out', () => {
  for (const v of ['', null, undefined, '   ']) assert.equal(categoryLabel(v), '')
})

test('a name the marketplace admin renamed wins over the canonical list', () => {
  const fromApi = [{ slug: 'kitchen-dining', name: 'Kitchen, Dining & Bar' }]
  assert.equal(categoryLabel('kitchen-dining', fromApi), 'Kitchen, Dining & Bar')
  // A slug the API list does not have still falls back, not to the slug.
  assert.equal(categoryLabel('art-decor', fromApi), 'Art & Decor')
  assert.equal(categoryLabel('brand-new', fromApi), 'Brand New')
})

test('every screen that shows a category uses the shared helper', () => {
  for (const file of ['admin/Listings.tsx', 'seller/Products.tsx', 'views/Products.tsx', 'views/Shop.tsx']) {
    assert.match(src(file), /categoryLabel/, file)
    // No screen does its own slug→name lookup, and none falls back to the bare slug.
    assert.doesNotMatch(src(file), /\?\.name \|\| slug/, file)
    assert.doesNotMatch(src(file), /find\(\(c\) => c\.slug === (slug|filters\.category)\)/, file)
  }
  // Maker cards label the booth category through the same helper, via the shared meta line.
  assert.match(readFileSync(new URL('../../../../packages/shared/src/index.ts', import.meta.url), 'utf8'),
    /shopMetaLine[\s\S]*?categoryLabel\(shop\?\.category\)/)
})
