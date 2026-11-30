// Empty states (Step 5): one EmptyState pattern with a clear call to action using the official UI terms.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = (p) => readFileSync(new URL('../../src/' + p, import.meta.url), 'utf8')

test('EMPTY_CTA uses the official UI terms', () => {
  const ui = src('components/ui.tsx')
  for (const t of ["shopAll: { label: 'Shop All', href: '/products' }", "openYourShop: { label: 'Open Your Shop', href: '/sell' }"]) assert(ui.includes(t), t)
  for (const banned of ['Vendor Studio', 'Admin Dashboard', 'Create Bazaar Booth', 'Vendor Orders']) assert(!ui.includes(banned), banned)
})
test('bag and checkout share one empty bag view with Shop All', () => {
  assert.match(src('views/Cart.tsx'), /<EmptyState icon=\{ShoppingBag\} title="Your bag is empty" body="[^"]+" cta=\{EMPTY_CTA\.shopAll\} \/>/)
  assert.match(src('views/Checkout.tsx'), /if \(!cart\.items\.length\) return <div className="vb-container vb-page"><EmptyBag \/><\/div>/)
})
