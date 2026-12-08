// A category with no image showed the generic gray photo placeholder, which reads as a broken tile on the Home
// "Shop by category" row. Those tiles now get a styled fallback on the brand tokens, with the category's own name.
// Products keep the shared placeholder: a missing product photo is a missing photo, not a design element.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = (p) => readFileSync(new URL('../../src/' + p, import.meta.url), 'utf8')
const cards = () => src('components/Cards.tsx')

test('there is one category tile image component, and Home uses it', () => {
  assert.match(cards(), /export function CategoryTileImage/)
  const home = src('views/Home.tsx')
  const row = home.slice(home.indexOf('Shop by category'), home.indexOf('New arrivals'))
  const uses = (row.match(/<CategoryTileImage/g) || []).length
  // The API categories and the Personalized Gifts tile beside them.
  assert.equal(uses, 2, 'every tile in the row uses it')
  assert.doesNotMatch(row, /<Media src=\{c\.image\}/, 'Home no longer wires Media for tiles itself')
  assert.doesNotMatch(row, /<Media src=\{null\}/, 'the Personalized Gifts tile is not a bare gray box')
})

test('the fallback is built from brand tokens and names the category', () => {
  const component = cards().slice(cards().indexOf('export function CategoryTileImage'))
  const body = component.slice(0, component.indexOf('\n}'))
  assert.match(body, /fallback=/, 'it passes a fallback rather than letting the gray placeholder through')
  assert.match(body, /\{name\}/, 'the category name is shown')
  // Brand tokens, not an ad-hoc gray.
  assert.match(body, /bg-vb-wash/)
  assert.doesNotMatch(body, /bg-gray|#(?:ccc|ddd|eee)/i)
})

test('the shared product placeholder is untouched', () => {
  // Media's own default stays the icon-only placeholder for products with no photo.
  assert.match(cards(), /vb-photo-fallback/)
  const productCard = cards().slice(cards().indexOf('export function ProductCard'))
  assert.doesNotMatch(productCard.slice(0, productCard.indexOf('\n}')), /CategoryTileImage/)
})

test('no product is hidden for want of a photo', () => {
  // The listing query filters on status only; nothing excludes a product because images is empty.
  const catalog = src('../../api/src/routes/catalog.ts')
  assert.doesNotMatch(catalog, /images\s*(?:<>|!=|=)\s*'\{\}'|array_length\(p\.images/)
  assert.doesNotMatch(catalog, /cardinality\(p\.images\)/)
})
