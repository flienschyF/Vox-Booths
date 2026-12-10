// Bazaar Days (My Shop Dashboard): the rules behind "can I claim this booth, and if not, why", the ET dates, the
// friendly error messages, and source checks that the page and data module are wired the way the PR promises.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = (p) => readFileSync(new URL('../../src/' + p, import.meta.url), 'utf8')
const {
  BAZAAR_ERROR_MESSAGES, BLOCKED, actionErrorMessage, addMonths, boothsLabel, claimDeadline, claimState, dayWhen, monthKey, monthTitle, phaseAt,
} = await import('../../src/lib/bazaarDayRules.ts')

// Sat Jan 16 2027, 10 am – 4 pm ET (EST, UTC-5); claims close two days before.
const DAY = {
  id: 'bd_1', slug: 'january-bazaar-day', name: 'January Bazaar Day', theme: 'Woodwork',
  startsAt: '2027-01-16T15:00:00.000Z', endsAt: '2027-01-16T21:00:00.000Z', timeZone: 'America/New_York',
  status: 'published', phase: 'upcoming', capacity: 24, claimedCount: 10, claimClosesAt: '2027-01-14T15:00:00.000Z',
}
const BEFORE = new Date('2027-01-05T12:00:00.000Z')
const AFTER_DEADLINE = new Date('2027-01-15T12:00:00.000Z')
const DURING = new Date('2027-01-16T17:00:00.000Z')
const AFTER = new Date('2027-01-17T12:00:00.000Z')
const MINE = { id: 'bb_1', bazaarDayId: 'bd_1', status: 'claimed', claimedAt: '2027-01-02T00:00:00Z', withdrawnAt: null, bazaarDay: DAY }
const state = (day, opts = {}) => claimState({ ...DAY, ...day }, { shopApproved: true, now: BEFORE, ...opts })

describe('can I claim a booth, and if not, why', () => {
  test('an approved shop can claim an upcoming, published Bazaar Day with booths left before the deadline', () => {
    assert.deepEqual(state({}), { kind: 'claimable' })
  })
  test('each reason the button is disabled, with its label and sentence', () => {
    const reason = (s) => (s.kind === 'blocked' ? [s.reason, s.label] : [s.kind])
    assert.deepEqual(reason(state({ claimedCount: 24 })), ['full', 'Full'])
    assert.deepEqual(reason(state({}, { now: AFTER_DEADLINE })), ['closed', 'Claiming closed'])
    assert.deepEqual(reason(state({}, { now: DURING })), ['started', 'Started'])
    assert.deepEqual(reason(state({}, { now: AFTER })), ['ended', 'Ended'])
    assert.deepEqual(reason(state({ status: 'cancelled' })), ['cancelled', 'Cancelled'])
    const shop = state({}, { shopApproved: false })
    assert.equal(shop.reason, 'shop')
    assert.equal(shop.message, 'Your shop must be approved before you can claim a booth.')
    assert.deepEqual(shop.link, { href: '/studio', label: 'See your shop status' })
  })
  test('the order of reasons: cancelled first, then time, then shop status, then deadline, then capacity', () => {
    assert.equal(state({ status: 'cancelled', claimedCount: 24 }, { now: AFTER, shopApproved: false }).reason, 'cancelled')
    assert.equal(state({ claimedCount: 24 }, { now: DURING, shopApproved: false }).reason, 'started')
    assert.equal(state({ claimedCount: 24 }, { shopApproved: false }).reason, 'shop')
    assert.equal(state({ claimedCount: 24 }, { now: AFTER_DEADLINE }).reason, 'closed')
  })
  test('my own booth: "Booth claimed", withdraw only before the start, even when the day is full', () => {
    assert.deepEqual(state({ claimedCount: 24 }, { mine: MINE }), { kind: 'claimed', canWithdraw: true })
    assert.deepEqual(state({}, { mine: MINE, now: AFTER_DEADLINE }), { kind: 'claimed', canWithdraw: true }, 'the claim deadline does not stop a withdraw')
    assert.deepEqual(state({}, { mine: MINE, now: DURING }), { kind: 'claimed', canWithdraw: false })
    assert.deepEqual(state({}, { mine: MINE, now: AFTER }), { kind: 'claimed', canWithdraw: false })
    assert.equal(state({ status: 'cancelled' }, { mine: MINE }).reason, 'cancelled')
  })
  test('a withdrawn booth can be claimed again while the rules allow it', () => {
    assert.deepEqual(state({}, { mine: { ...MINE, status: 'withdrawn' } }), { kind: 'claimable' })
  })
  test('the phase follows the clock, not a stale API value', () => {
    assert.equal(phaseAt({ ...DAY, phase: 'upcoming' }, DURING), 'live')
    assert.equal(phaseAt({ ...DAY, phase: 'live' }, AFTER), 'ended')
    assert.equal(phaseAt({ ...DAY, startsAt: 'nope', phase: 'live' }, BEFORE), 'live', 'unusable dates fall back to the API phase')
  })
  test('every blocked reason has a label and a sentence', () => {
    for (const [k, v] of Object.entries(BLOCKED)) assert.ok(v.label && v.message, k)
  })
})

describe('dates are shown in ET', () => {
  test('one-day Bazaar Day, booths and deadline', () => {
    assert.equal(dayWhen(DAY), 'Sat, Jan 16 · 10 AM – 4 PM ET')
    assert.equal(boothsLabel(DAY), '10/24 booths')
    assert.equal(claimDeadline(DAY), 'Thu, Jan 14, 10 AM ET')
    assert.equal(claimDeadline({ ...DAY, claimClosesAt: null }), null)
    assert.equal(dayWhen({ ...DAY, startsAt: '', endsAt: '' }), 'Date to be announced')
  })
  test('summer time and minutes', () => {
    assert.equal(dayWhen({ ...DAY, startsAt: '2027-07-10T14:30:00.000Z', endsAt: '2027-07-10T20:00:00.000Z' }), 'Sat, Jul 10 · 10:30 AM – 4 PM ET')
  })
  test('the month is the ET month: 11 pm ET on Jan 31 is still January', () => {
    assert.equal(monthKey(new Date('2027-02-01T04:00:00.000Z')), '2027-01')
    assert.equal(monthKey(new Date('2027-02-01T05:00:00.000Z')), '2027-02')
    assert.equal(addMonths('2026-12', 1), '2027-01')
    assert.equal(monthTitle('2027-01'), 'January 2027')
  })
})

describe('API errors become friendly messages', () => {
  test('409 / 403 / 422 / 429 and the fallback', () => {
    assert.match(actionErrorMessage({ status: 409 }, 'claim'), /can no longer be claimed/)
    assert.match(actionErrorMessage({ status: 409 }, 'withdraw'), /has started/)
    assert.equal(actionErrorMessage({ status: 403 }, 'claim'), 'Your shop must be approved before you can claim a booth.')
    assert.equal(actionErrorMessage({ status: 422, details: [{ field: 'id', message: 'Unknown Bazaar Day' }] }, 'claim'), 'Unknown Bazaar Day')
    assert.match(actionErrorMessage({ status: 429 }, 'claim'), /Wait a minute/)
    assert.equal(actionErrorMessage(new Error('boom'), 'claim'), 'Something went wrong. Please try again.')
  })
  test('the codes #118 returns get their own message; unknown codes fall back to the status message', () => {
    const m = (status, code) => actionErrorMessage({ status, code }, 'claim')
    assert.match(m(409, 'BAZAAR_FULL'), /full/)
    assert.match(m(409, 'BOOTH_ALREADY_CLAIMED'), /already has a booth/)
    assert.match(m(409, 'CLAIMING_CLOSED'), /deadline/)
    assert.match(m(409, 'BAZAAR_STARTED'), /already started/)
    assert.match(m(409, 'BAZAAR_NOT_PUBLISHED'), /not open/)
    assert.equal(m(403, 'SHOP_NOT_APPROVED'), 'Your shop must be approved before you can claim a booth.')
    assert.match(m(409, 'SOMETHING_NEW'), /can no longer be claimed/)
    assert.deepEqual(Object.keys(BAZAAR_ERROR_MESSAGES).sort(), ['BAZAAR_FULL', 'BAZAAR_NOT_PUBLISHED', 'BAZAAR_STARTED', 'BOOTH_ALREADY_CLAIMED', 'CLAIMING_CLOSED', 'SHOP_NOT_APPROVED'])
  })
})

describe('wiring', () => {
  test('the pages get data only from src/lib/bazaarDays.ts, which calls the API (no mock left)', () => {
    const data = src('lib/bazaarDays.ts')
    for (const page of [src('seller/BazaarDays.tsx'), src('admin/BazaarDays.tsx')]) assert.doesNotMatch(page, /from '\.\.\/api'|mocks\//)
    assert.doesNotMatch(data, /USE_API|mock/i)
    assert.doesNotMatch(src('api/http.js'), /removeBazaarDayBooth/, 'staff booth removal is not offered (API: 409 NOT_SUPPORTED)')
    for (const p of ["'/api/bazaar-days'", "'/api/bazaar-days/next'", '/booths`', '/booths/mine`', "'/api/me/bazaar-booths'"]) assert.ok(src('api/http.js').includes(p), p)
  })
  test('withdraw asks in the page, never with a browser dialog; required states are present', () => {
    const page = src('seller/BazaarDays.tsx')
    assert.doesNotMatch(page, /\b(window\.)?(confirm|alert)\(/)
    assert.match(page, /Yes, withdraw/); assert.match(page, /Keep my booth/)
    assert.match(page, /No Bazaar Days scheduled yet/)
    assert.match(page, /skeleton=/); assert.match(page, /errorTitle=/)
  })
  test('the dashboard has a Bazaar Days link and no Event Bazaar application pages', () => {
    const shell = src('dashboard/DashboardShell.tsx')
    assert.match(shell, /label: 'Bazaar Days', url: '\/studio\/bazaar-days'/)
    assert.doesNotMatch(shell, /Apply for a Booth|My Applications|Event Bazaar|organizer/i)
  })
})
