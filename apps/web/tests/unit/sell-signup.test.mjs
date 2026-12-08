// Open Your Shop advertised two paid plans as "Planned, not available yet", and asked for everything in one long
// form. It now shows the one plan that exists plus a waitlist note, and splits the form into two steps.
//
// The split is visual only: POST /api/seller/applications takes the whole application in one request, and requires
// fullName, email and password together with the shop fields when the visitor has no account. The contract is
// unchanged — step 2 submits, step 1 only gates.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sellStepFields, firstStepWithError } from '../../src/lib/sellSteps.ts'

const src = (p) => readFileSync(new URL('../../src/' + p, import.meta.url), 'utf8')

test('step 1 collects the account and the shop name; step 2 the shop details', () => {
  assert.deepEqual(sellStepFields(1), ['shopName', 'fullName', 'email', 'password'])
  assert.deepEqual(sellStepFields(2), ['category', 'city', 'state'])
})

test('a field error sends the seller back to the step that owns the field', () => {
  assert.equal(firstStepWithError({ email: 'taken' }), 1)
  assert.equal(firstStepWithError({ password: 'too short' }), 1)
  assert.equal(firstStepWithError({ city: 'not a city' }), 2)
  assert.equal(firstStepWithError({ city: 'x', email: 'y' }), 1, 'the earliest step wins')
  assert.equal(firstStepWithError({}), null)
  // An error on a field no step owns must not strand the seller on a step that cannot show it.
  assert.equal(firstStepWithError({ somethingElse: 'x' }), null)
})

test('only the one real plan is offered, with a waitlist note instead of unavailable tiers', () => {
  const sell = src('views/Sell.tsx')
  assert.doesNotMatch(sell, /Planned, not available yet/)
  assert.doesNotMatch(sell, /\$9\.99|\$19\.99/, 'no price is shown for something that cannot be bought')
  assert.doesNotMatch(sell, /Growth Booth|Premium Booth/)
  assert.match(sell, /Pro tools coming soon/)
  assert.match(sell, /waitlist/i)
})

test('the form is two steps, and only the last one submits', () => {
  const sell = src('views/Sell.tsx')
  assert.match(sell, /sellStepFields/)
  assert.match(sell, /firstStepWithError/)
  assert.match(sell, /type="submit"/)
  // The Continue control advances; it must not submit the half-filled form.
  assert.match(sell, /type="button"[^>]*onClick=\{[^}]*next/, 'Continue is a button, not a submit')
  // Still exactly one request, with the whole application.
  assert.equal((sell.match(/api\.seller\.apply\(/g) || []).length, 1)
})

test('the official UI term is kept and the step is announced', () => {
  const sell = src('views/Sell.tsx')
  assert.match(sell, /Open Your Shop/)
  for (const banned of ['Vendor Studio', 'Admin Dashboard', 'Create Bazaar Booth', 'Vendor Orders'])
    assert.doesNotMatch(sell, new RegExp(banned), banned)
  assert.match(sell, /Step 1 of 2|Step \{step\} of 2/)
})
