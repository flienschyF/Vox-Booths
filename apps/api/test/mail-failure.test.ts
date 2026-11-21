import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { env } from '../src/lib/env'
import { sendMail } from '../src/lib/services'

// Pure checks: the provider is replaced by a fake fetch; nothing leaves the process.
const TO = 'private.person@example.test', SUBJECT = 'Your order VB-SECRET1 confirmed', HTML = '<p>Order VB-SECRET1, access key k-123</p>'
const original = { fetch: globalThis.fetch, key: env.resendApiKey, error: console.error, log: console.log }
let logged: string[] = []
const unhandled: unknown[] = []
const onUnhandled = (reason: unknown) => { unhandled.push(reason) }

beforeEach(() => {
  logged = []; unhandled.length = 0
  env.resendApiKey = 'unit-test-placeholder'
  console.error = (...a: unknown[]) => { logged.push(a.map(String).join(' ')) }
  console.log = (...a: unknown[]) => { logged.push(a.map(String).join(' ')) }
  process.on('unhandledRejection', onUnhandled)
})
afterEach(() => {
  globalThis.fetch = original.fetch; env.resendApiKey = original.key; console.error = original.error; console.log = original.log
  process.off('unhandledRejection', onUnhandled)
})

const expectRedacted = () => {
  const text = logged.join('\n')
  for (const secret of [TO, 'private.person', SUBJECT, 'VB-SECRET1', 'k-123', 'provider echoed']) expect(text).not.toContain(secret)
}

describe('sendMail failures', () => {
  test.each([400, 422, 429, 500, 503])('a provider %d is logged as event and status only', async (status) => {
    globalThis.fetch = (async () => new Response(`provider echoed ${TO}: ${SUBJECT}`, { status })) as any
    await expect(sendMail(TO, SUBJECT, HTML)).resolves.toBeUndefined()
    expect(logged).toEqual([JSON.stringify({ event: 'mail_send_failed', status })])
    expectRedacted()
  })
  test('a network error is caught: the promise resolves and the log has no recipient or content', async () => {
    globalThis.fetch = (async () => { throw new Error(`connect failed while sending to ${TO}: ${SUBJECT}`) }) as any
    await expect(sendMail(TO, SUBJECT, HTML)).resolves.toBeUndefined()
    expect(logged).toEqual([JSON.stringify({ event: 'mail_send_failed', status: null })])
    expectRedacted()
  })
  test('a fire-and-forget call (as the routes make) never produces an unhandled rejection', async () => {
    globalThis.fetch = (async () => { throw new Error('provider down') }) as any
    void sendMail(TO, SUBJECT, HTML)
    await new Promise((r) => setTimeout(r, 20))
    expect(unhandled).toEqual([])
  })
  test('a successful send logs nothing', async () => {
    globalThis.fetch = (async () => new Response('{"id":"x"}', { status: 200 })) as any
    await sendMail(TO, SUBJECT, HTML)
    expect(logged).toEqual([])
  })
})
