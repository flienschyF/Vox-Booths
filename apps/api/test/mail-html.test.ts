import { afterEach, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { formatCents } from '@voxbazaar/shared'
import { env } from '../src/lib/env'
import { escapeHtml, html, joinHtml, mailSubject, safeHtml, type SafeHtml } from '../src/lib/mail-html'
import { mail } from '../src/lib/mail-templates'
import { mailLayout, sendMail } from '../src/lib/services'

// Pure checks: no database and no network (fetch is replaced where a send is exercised).
const LINK = '<a href="https://evil.example">x</a>'
const SCRIPT = '<script>alert(1)</script>'
const EVIL = `${LINK}${SCRIPT}`
const ESCAPED = '&lt;a href=&quot;https://evil.example&quot;&gt;x&lt;/a&gt;&lt;script&gt;alert(1)&lt;/script&gt;'
const layout = (title: string, body: string) => mailLayout(title, body as SafeHtml)
const W = env.webUrl

function expectEscaped(htmlOut: string, times = 1) {
  expect(htmlOut).not.toContain('<a href="https://evil.example"')
  expect(htmlOut).not.toContain('<script')
  expect(htmlOut.split(ESCAPED).length - 1).toBeGreaterThanOrEqual(times)
}

describe('mail-html helpers', () => {
  test('escapeHtml covers & < > " and \'', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;')
    expect(escapeHtml(undefined)).toBe('')
    expect(escapeHtml(42)).toBe('42')
  })
  test('html`` escapes every value by default and only safeHtml() fragments pass through', () => {
    expect<string>(html`<p>${SCRIPT}</p>`).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>')
    const inner = html`<b>${'<i>'}</b>`
    expect<string>(html`<p>${inner}</p>`).toBe('<p>&lt;b&gt;&amp;lt;i&amp;gt;&lt;/b&gt;</p>')
    expect<string>(html`<p>${safeHtml(inner)}</p>`).toBe('<p><b>&lt;i&gt;</b></p>')
    expect<string>(joinHtml([html`${'a<'}`, html`b`], '<br>')).toBe('a&lt;<br>b')
  })
  test('mailLayout escapes the title', () => {
    expect(mailLayout(SCRIPT, html`<p>ok</p>`)).toContain('<h2 style="font-family:Georgia,serif">&lt;script&gt;alert(1)&lt;/script&gt;</h2><p>ok</p>')
  })
  test('subjects lose CR/LF and other control characters and are cut to 200 characters', () => {
    expect(mailSubject('Order 1 confirmed\r\nBcc: victim@example.test')).toBe('Order 1 confirmed Bcc: victim@example.test')
    expect(mailSubject('a\u0000b\tc\u007fd')).toBe('a b c d')
    expect(mailSubject('x'.repeat(250))).toHaveLength(200)
    expect(mailSubject(`<b>${SCRIPT}</b>`)).toBe(`<b>${SCRIPT}</b>`) // plain text: not HTML-escaped
  })
})

describe('sendMail cleans the subject it sends', () => {
  const original = { fetch: globalThis.fetch, key: env.resendApiKey, log: console.log }
  afterEach(() => { globalThis.fetch = original.fetch; env.resendApiKey = original.key; console.log = original.log })
  test('the provider request carries a single-line subject', async () => {
    const bodies: any[] = []
    env.resendApiKey = 'unit-test-placeholder'
    globalThis.fetch = (async (_url: string, init: any) => { bodies.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }) }) as any
    await sendMail('buyer@example.test', 'Your order from Shop\r\nBcc: victim@example.test has shipped', '<p>x</p>')
    expect(bodies).toHaveLength(1)
    expect(bodies[0].subject).toBe('Your order from Shop Bcc: victim@example.test has shipped')
    expect(bodies[0].subject).not.toMatch(/[\r\n]/)
  })
  test('the development log carries the same cleaned subject', async () => {
    const lines: string[] = []
    env.resendApiKey = ''
    console.log = (...a: unknown[]) => { lines.push(a.join(' ')) }
    await sendMail('buyer@example.test', 'Hello\r\nBcc: victim@example.test', '<p>x</p>')
    expect(lines.join('\n')).toContain('subject="Hello Bcc: victim@example.test"')
  })
})

// Each mail type: benign values produce exactly the HTML of the original inline template; user values are escaped.
describe('every transactional email', () => {
  test('shop status (admin)', () => {
    const shop = { name: 'Clay & Co', slug: 'clay-co' }
    expect(mail.shopStatus(shop, 'approved', '')).toEqual(['VoxBazaar: Clay & Co approved', layout('Shop approved', `<p>Your booth is live at ${W}/shop/clay-co.</p>`)])
    expect(mail.shopStatus(shop, 'pending', '')[1]).toBe(layout('Shop pending', '<p>Your shop is back under review.</p>'))
    expectEscaped(mail.shopStatus(shop, 'rejected', EVIL)[1])
    expectEscaped(mail.shopStatus(shop, 'suspended', EVIL)[1])
    expect(mail.shopStatus({ name: 'x', slug: 'a b"<c>' }, 'approved', '')[1]).toContain(`${W}/shop/a%20b%22%3Cc%3E.`)
    expect(mail.shopStatus({ name: EVIL, slug: 's' }, 'approved', '')[0]).toBe(`VoxBazaar: ${EVIL} approved`)
  })
  test('listing removed (admin)', () => {
    expect(mail.listingRemoved('Mug', 'Not handmade')).toEqual(['Listing removed: Mug', layout('A listing was removed', '<p>“Mug” was removed: Not handmade. Reply to this email to appeal.</p>')])
    expectEscaped(mail.listingRemoved(EVIL, EVIL)[1], 2)
  })
  test('listing photos changed (admin)', () => {
    expect(mail.listingPhotosChanged('Mug', 2)).toEqual(['Photos updated: Mug', layout('Marketplace Admin updated your listing photos', '<p>The photos of “Mug” were changed by VoxBazaar Marketplace Admin. The listing now has 2 photos. Reply to this email if you have questions.</p>')])
    expect(mail.listingPhotosChanged('Mug', 1)[1]).toContain('now has 1 photo.')
    expectEscaped(mail.listingPhotosChanged(EVIL, 0)[1])
  })
  test('refund issued (admin)', () => {
    expect(mail.refundIssued('VB-1-1', 1250)).toEqual(['Refund issued for VB-1-1', layout('Refund issued', `<p>We refunded ${formatCents(1250)} to your original payment method. It can take 5–10 business days to appear.</p>`)])
  })
  test('staff welcome (admin)', () => {
    const body = (existing: boolean) => `<p>You now have Support access to Marketplace Admin.</p>`
      + `<p>Before you can use it, you must set up a second factor (an authenticator app). Your Super Admin will give you a one-time enrollment token in person or through another private channel. VoxBazaar never sends it by email.</p>`
      + `<p>Then sign in at <a href="${W}/login">${W}/login</a>${existing ? '' : ' with the temporary password you were given'} and enter your authenticator code.</p>`
    expect(mail.staffWelcome('support', false)).toEqual(['You were added to VoxBazaar Marketplace Admin', layout('Welcome to the team', body(false))])
    expect(mail.staffWelcome('support', true)[1]).toBe(layout('Welcome to the team', body(true)))
    expect(mail.staffWelcome(EVIL, false)[1]).not.toContain('<script')
  })
  test('welcome (register)', () => {
    expect(mail.welcome('Avery Buyer')).toEqual(['Welcome to VoxBazaar', layout('Welcome to VoxBazaar', '<p>Hi Avery Buyer, your account is ready.</p>')])
    expectEscaped(mail.welcome(EVIL)[1])
  })
  test('authenticator set up (staff MFA)', () => {
    const at = new Date('2026-11-19T10:00:00Z')
    expect(mail.mfaEnrolled(at)).toEqual(['A new authenticator was set up on your VoxBazaar staff account', layout('New authenticator',
      `<p>A new authenticator was set up at ${at.toUTCString()}.</p><p>If this wasn't you, contact your Super Admin right away.</p>`)])
  })
  test('order confirmed (buyer)', () => {
    const out = mail.orderConfirmed({ id: 'VB-ABC12', accessKey: 'key-1', totalCents: 4200, makers: 2 })
    expect(out).toEqual(['Order VB-ABC12 confirmed', layout('Thank you, your order is in.',
      `<p>Order <b>VB-ABC12</b> · ${formatCents(4200)}</p><p>Your order went to 2 makers. Each ships separately with its own tracking.</p><p><a href="${W}/orders/VB-ABC12?key=key-1">View your order</a></p>`)])
    expect(mail.orderConfirmed({ id: 'VB-1', accessKey: 'k', totalCents: 100, makers: 1 })[1]).toContain('went to 1 maker.')
    const odd = mail.orderConfirmed({ id: 'a/b"<c>', accessKey: 'k&x=1 "', totalCents: 1, makers: 1 })[1]
    expect(odd).toContain(`href="${W}/orders/a%2Fb%22%3Cc%3E?key=k%26x%3D1%20%22"`)
    expect(odd).toContain('<b>a/b&quot;&lt;c&gt;</b>')
  })
  test('new order (seller)', () => {
    expect(mail.newOrder('VB-1-1', [{ title: 'Mug', quantity: 2 }, { title: 'Vase', quantity: 1 }], 1900)).toEqual(['New order VB-1-1', layout('You have a new order',
      `<p>Mug × 2<br>Vase × 1</p><p>You earn ${formatCents(1900)}. <a href="${W}/studio/orders">Open My Shop Dashboard</a></p>`)])
    expectEscaped(mail.newOrder('VB-1-1', [{ title: EVIL, quantity: 1 }, { title: EVIL, quantity: 1 }], 1)[1], 2)
  })
  test('buyer question (messages)', () => {
    expect(mail.buyerQuestion('Is it microwave safe?')).toEqual(['New question from a buyer', layout('A buyer sent you a message',
      `<p>Is it microwave safe?</p><p><a href="${W}/studio/messages">Reply in My Shop Dashboard</a></p>`)])
    expectEscaped(mail.buyerQuestion(EVIL)[1])
  })
  test('thread reply (messages)', () => {
    expect(mail.threadReply(true, 'Clay Co', 'Yes')).toEqual(['Clay Co replied', layout('Clay Co replied', '<p>Yes</p>')])
    expect(mail.threadReply(false, 'Clay Co', 'Thanks')).toEqual(['New buyer message', layout('A buyer replied', '<p>Thanks</p>')])
    const out = mail.threadReply(true, EVIL, EVIL)[1]
    expectEscaped(out, 2) // shop name in the title and the message body
  })
  test('seller welcome (Open Your Shop)', () => {
    expect(mail.sellerWelcome('Clay Co')).toEqual(['Your VoxBazaar shop is being set up', layout('Welcome, maker!',
      `<p>Clay Co is under review. Meanwhile, verify your identity, connect payouts and add products in <a href="${W}/studio">My Shop Dashboard</a>.</p>`)])
    expectEscaped(mail.sellerWelcome(EVIL)[1])
  })
  test('order cancelled (seller)', () => {
    expect(mail.orderCancelled('Clay Co', 'VB-1-1', 800)).toEqual(['Part of your order was cancelled', layout('Order cancelled',
      `<p>Clay Co cancelled order VB-1-1. We refunded ${formatCents(800)} to your original payment method.</p>`)])
    expectEscaped(mail.orderCancelled(EVIL, 'VB-1-1', 800)[1])
  })
  test('shipped (seller)', () => {
    expect(mail.shipped('Clay Co', 'USPS', '9400 1234')).toEqual(['Your order from Clay Co has shipped', layout('On its way!', '<p>USPS tracking: <b>9400 1234</b></p>')])
    expectEscaped(mail.shipped('Clay Co', EVIL, EVIL)[1], 2)
  })
  test('ready for pickup (seller)', () => {
    expect(mail.readyForPickup('Clay Co')).toEqual(['Ready for pickup at Clay Co', layout('Ready for pickup', '<p>Clay Co will message you a pickup time and place.</p>')])
    expectEscaped(mail.readyForPickup(EVIL)[1])
  })
})

test('no route builds email HTML itself: every send goes through mail-templates', () => {
  const routes = ['admin', 'auth', 'mfa', 'orders', 'seller', 'catalog', 'misc']
  let sends = 0
  for (const name of routes) {
    const source = readFileSync(fileURLToPath(new URL(`../src/routes/${name}.ts`, import.meta.url)), 'utf8')
    expect(source).not.toMatch(/mailLayout\(/)
    for (const line of source.split('\n').filter((l) => l.includes('sendMail('))) { sends++; expect(line).toMatch(/sendMail\([^,]+,\s*\.\.\.mail\.[a-zA-Z]+\(/) }
  }
  expect(sends).toBe(15)
})
