import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_PRICE_CENTS, centsToInput, parseDollars, priceLabel, readCents } from '../../src/lib/priceFilter.ts'

describe('Shop All price filter helpers (dollars in the UI, integer cents to the API)', () => {
  test('parseDollars turns what people type into integer cents', () => {
    for (const [input, cents] of [['25', 2500], ['25.5', 2550], ['25.50', 2550], ['0.99', 99], ['$1,250', 125000], [' 7 ', 700], ['100000', MAX_PRICE_CENTS], ['0', 0]])
      assert.equal(parseDollars(input), cents, input)
  })
  test('empty means no limit', () => { assert.equal(parseDollars(''), null); assert.equal(parseDollars('   '), null) })
  test('anything else is invalid, including more than 2 decimals and more than $100,000', () => {
    for (const input of ['abc', '-5', '1.234', '1e3', '100000.01', '1,0,0.5.5', '$', '12 34']) assert.equal(parseDollars(input), undefined, input)
  })
  test('no floating-point drift: 0.29 and 19.99 stay exact', () => {
    assert.equal(parseDollars('0.29'), 29); assert.equal(parseDollars('19.99'), 1999); assert.equal(parseDollars('1.10'), 110)
  })
  test('readCents accepts only whole cents within range from the URL', () => {
    assert.equal(readCents('2500'), 2500); assert.equal(readCents('0'), 0)
    for (const v of [null, '', '-1', '1.5', 'x', '10000001']) assert.equal(readCents(v), undefined, String(v))
  })
  test('centsToInput and priceLabel', () => {
    assert.equal(centsToInput(2500), '25'); assert.equal(centsToInput(2550), '25.50'); assert.equal(centsToInput(5), '0.05'); assert.equal(centsToInput(undefined), '')
    assert.equal(priceLabel(2000, 4550), '$20.00 – $45.50'); assert.equal(priceLabel(2000, undefined), '$20.00 and up'); assert.equal(priceLabel(undefined, 4550), 'Up to $45.50')
  })
})
