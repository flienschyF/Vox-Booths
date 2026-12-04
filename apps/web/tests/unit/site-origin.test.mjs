// Copy promised "voxbazaar.com/shop/…" while the site runs on netlify.app, so the booth address shown to a seller
// was simply wrong. It is now taken from the origin the page is actually served from.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bareOrigin, boothAddress } from '../../src/lib/origin.ts'

const src = (p) => readFileSync(new URL('../../src/' + p, import.meta.url), 'utf8')

test('the scheme and any trailing slash are dropped', () => {
  assert.equal(bareOrigin('https://voxbazaar.netlify.app'), 'voxbazaar.netlify.app')
  assert.equal(bareOrigin('http://localhost:3000'), 'localhost:3000')
  assert.equal(bareOrigin('https://voxbazaar.com/'), 'voxbazaar.com')
  assert.equal(bareOrigin('https://voxbazaar.com///'), 'voxbazaar.com')
})

test('an empty or broken origin yields nothing rather than a wrong promise', () => {
  for (const v of ['', null, undefined, '   ']) assert.equal(bareOrigin(v), '')
})

test('the booth address joins the live origin with the slug', () => {
  assert.equal(boothAddress('https://voxbazaar.netlify.app', 'handmade-by-anna'), 'voxbazaar.netlify.app/shop/handmade-by-anna')
  assert.equal(boothAddress('https://voxbazaar.com', 'anna'), 'voxbazaar.com/shop/anna')
  // No slug yet: show the shape, not a dangling slash.
  assert.equal(boothAddress('https://voxbazaar.com', ''), 'voxbazaar.com/shop/your-shop')
})

test('no page hardcodes the production domain as a booth address', () => {
  for (const file of ['seller/Booth.tsx', 'views/Sell.tsx']) {
    const text = src(file)
    assert.doesNotMatch(text, /voxbazaar\.com\/shop/, file)
    assert.match(text, /useSiteOrigin|boothAddress|bareOrigin/, file)
  }
})

test('the origin is read after mount, never during render', () => {
  // Reading window.location during render would differ between the server and the browser and break hydration.
  const lib = src('lib/origin.ts')
  assert.match(lib, /useEffect/)
  const hook = lib.slice(lib.indexOf('export function useSiteOrigin'))
  const beforeEffect = hook.slice(0, hook.indexOf('useEffect'))
  assert.doesNotMatch(beforeEffect, /window\./, 'window is only touched inside the effect')
  // The server-rendered value comes from configuration, so the markup is stable.
  assert.match(hook, /config\.siteUrl/)
})

test('support email addresses are left alone', () => {
  // Only the booth-address promise changes; support@voxbazaar.com is a real address.
  assert.match(src('views/Help.tsx'), /support@voxbazaar\.com/)
})
