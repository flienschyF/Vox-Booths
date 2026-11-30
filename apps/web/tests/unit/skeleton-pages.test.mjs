// Which loading shape each page uses (Step 4 of the states work). Source checks: the unit suite has no DOM renderer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = (p) => readFileSync(new URL('../../src/' + p, import.meta.url), 'utf8')

test('Async can show a Skeleton shape instead of the spinner', () => {
  assert.match(src('components/ui.tsx'), /skeleton \? <Skeleton \{\.\.\.\(typeof skeleton === 'string' \? \{ variant: skeleton \} : skeleton\)\} \/> : <LoadingBlock \/>/)
})
test('Shop All loads with the product grid skeleton; product page with the detail skeleton', () => {
  assert.match(src('views/Products.tsx'), /<Skeleton variant="grid"/)
  assert.doesNotMatch(src('views/Products.tsx'), /animate-pulse/)
  assert.match(src('views/Product.tsx'), /<Async resource=\{res\} skeleton="detail"/)
})
test('My Orders loads with the list skeleton', () => {
  assert.match(src('views/Account.tsx'), /<Async resource=\{res\} skeleton=\{\{ variant: 'list', count: 3 \}\}>\{\(orders\)/)
})
