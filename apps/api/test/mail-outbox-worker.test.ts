import { describe, expect, test } from 'bun:test'
import { main, parseWorkerArgs, workerSettings } from '../src/jobs/mail-outbox-worker'
import { renderMail, runMailBatch, LEASE_MS, SEND_WINDOW_MS, type ClaimedMail, type MailOutboxStore } from '../src/lib/mail-outbox'
import { sendResendEmail } from '../src/lib/resend'
import { loadDatabaseConfig } from '../src/lib/database-config'

// Pure checks: no database, no network. A fake database client models the three 0009 functions (5-minute hard lease,
// attempts counted at claim, 5 attempts at most, immediate release on fail_outbox) and a fake provider replaces Resend.

const EMAIL = 'private.person@example.test'
const API_KEY = 'unit-test-resend-' + crypto.randomUUID()
const token = () => crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')

interface Row { id: number; to: string; template: string; payload: any; claimHash: string | null; claimedAt: number | null; attempts: number; sentAt: number | null; deadAt: number | null; lastError: string | null }
class FakeOutbox {
  rows: Row[] = []
  now = 1_800_000_000_000
  calls: { fn: string; args: unknown[] }[] = []
  role = { role: 'vb_mailer', session: 'vb_mailer', elevated: false, permitted: true, direct: false, columns: false }
  claimTokens: string[] = []
  add(template = 'password_reset', payload: any = { token: token() }, to = EMAIL) {
    const id = this.rows.length + 1
    this.rows.push({ id, to, template, payload, claimHash: null, claimedAt: null, attempts: 0, sentAt: null, deadAt: null, lastError: null })
    return id
  }
  row(id: number) { return this.rows.find((r) => r.id === id)! }
  private live = (r: Row, t: unknown) => r.sentAt == null && r.deadAt == null && r.claimHash === t && r.claimedAt != null && r.claimedAt > this.now - LEASE_MS
  claim(limit: number) {
    const n = Math.min(Math.max(limit ?? 10, 1), 50)
    for (const r of this.rows) if (r.sentAt == null && r.deadAt == null && r.attempts >= 5 && r.claimedAt != null && r.claimedAt < this.now - LEASE_MS) { r.deadAt = this.now; r.payload = {} }
    const picked = this.rows.filter((r) => r.sentAt == null && r.deadAt == null && r.attempts < 5 && (r.claimedAt == null || r.claimedAt < this.now - LEASE_MS)).slice(0, n)
    return picked.map((r) => {
      const ct = crypto.randomUUID() + ':' + r.id
      this.claimTokens.push(ct)
      Object.assign(r, { claimedAt: this.now, attempts: r.attempts + 1, claimHash: ct })
      return { id: String(r.id), to_email: r.to, template: r.template, payload: r.payload, claim_token: ct }
    })
  }
  complete(id: unknown, t: unknown) {
    const r = this.row(Number(id))
    if (!this.live(r, t)) return false
    Object.assign(r, { sentAt: this.now, payload: {}, claimHash: null })
    return true
  }
  fail(id: unknown, t: unknown, err: unknown) {
    const r = this.row(Number(id))
    if (!this.live(r, t)) return
    Object.assign(r, { claimedAt: null, claimHash: null, lastError: String(err).slice(0, 500) })
    if (r.attempts >= 5) Object.assign(r, { deadAt: this.now, payload: {} })
  }
  /** A tagged-template client, like Bun SQL. Only the role check and the three 0009 functions are accepted. */
  client() {
    const self = this
    const sql: any = async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?').replace(/\s+/g, ' ').trim()
      if (text.startsWith('select current_user as role')) {
        // F2/F3: the role check names the functions and the table by schema, and checks column grants too.
        for (const part of ["'voxbazaar.claim_outbox(integer)'", "'voxbazaar.complete_outbox(bigint, text)'", "'voxbazaar.fail_outbox(bigint, text, text)'",
          "has_table_privilege(current_user, 'voxbazaar.mail_outbox'", "has_any_column_privilege(current_user, 'voxbazaar.mail_outbox', 'SELECT, INSERT, UPDATE, REFERENCES')"])
          if (!text.includes(part)) throw new Error('Role check is missing ' + part)
        return [self.role]
      }
      if (/^select id, to_email, template, payload, claim_token from voxbazaar\.claim_outbox\(\?::integer\)$/.test(text)) { self.calls.push({ fn: 'claim', args: values }); return self.claim(values[0] as number) }
      if (/^select voxbazaar\.complete_outbox\(\?::bigint, \?\) as ok$/.test(text)) { self.calls.push({ fn: 'complete', args: values }); return [{ ok: self.complete(values[0], values[1]) }] }
      if (/^select voxbazaar\.fail_outbox\(\?::bigint, \?, \?\)$/.test(text)) { self.calls.push({ fn: 'fail', args: values }); self.fail(values[0], values[1], values[2]); return [{}] }
      throw new Error('Unexpected SQL in mail worker: ' + text)
    }
    sql.begin = async () => { throw new Error('The mail worker must not open transactions') }
    sql.unsafe = () => { throw new Error('Raw SQL is forbidden') }
    sql.closed = false
    sql.close = async () => { sql.closed = true }
    return sql
  }
}

interface Sent { body: any; headers: Record<string, string> }
type Answer = number | 'network' | 'hang' | { status: number; body: string }
const provider = (statuses: Answer[]) => {
  const sent: Sent[] = []
  let i = 0
  const fetchImpl = (async (_url: string, init: any) => {
    const s = statuses[Math.min(i++, statuses.length - 1)]!
    if (s === 'network') throw new Error(`connect failed while sending to ${EMAIL}`)
    if (s === 'hang') return new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))
    sent.push({ body: JSON.parse(init.body), headers: init.headers })
    if (typeof s === 'object') return new Response(s.body, { status: s.status })
    return new Response(`provider echoed ${EMAIL}`, { status: s })
  }) as unknown as typeof fetch
  return { fetchImpl, sent }
}

const ENV = { NODE_ENV: 'production', RESEND_API_KEY: API_KEY, MAIL_FROM: 'VoxBazaar <mail@staging.example.test>', WEB_URL: 'https://staging.example.test' }
const run = async (outbox: FakeOutbox, statuses: Answer[], args = ['--run', '--batch=10'], env: Record<string, string | undefined> = ENV) => {
  const lines: Record<string, unknown>[] = []
  const p = provider(statuses)
  const client = outbox.client()
  let created = 0
  const code = await main(args, env, { createClient: async () => { created++; return client }, fetchImpl: p.fetchImpl, log: (l) => lines.push(l) })
  return { code, lines, sent: p.sent, client, created }
}
const expectRedacted = (outbox: FakeOutbox, lines: unknown[]) => {
  const text = JSON.stringify(lines)
  const secrets = [EMAIL, 'private.person', API_KEY, 'Reset your', 'reset-password', 'provider echoed', ...outbox.claimTokens, ...outbox.rows.flatMap((r) => (r.payload?.token ? [r.payload.token] : []))]
  for (const s of secrets) expect(text).not.toContain(s)
}

describe('claims', () => {
  test('claim_outbox is called with the batch size and the worker sends at most that many', async () => {
    const outbox = new FakeOutbox()
    for (let i = 0; i < 7; i++) outbox.add()
    const { code, sent, lines } = await run(outbox, [200], ['--run', '--batch=3'])
    expect(code).toBe(0)
    expect(outbox.calls.filter((c) => c.fn === 'claim')).toEqual([{ fn: 'claim', args: [3] }])
    expect(sent).toHaveLength(3)
    expect(outbox.rows.filter((r) => r.sentAt != null).map((r) => r.id)).toEqual([1, 2, 3])
    expect(lines.at(-1)).toMatchObject({ event: 'mail_outbox_batch', status: 'ok', claimed: 3, sent: 3 })
  })
  test('batch bounds follow claim_outbox (1..50)', () => {
    expect(parseWorkerArgs(['--run']).batch).toBe(10)
    expect(parseWorkerArgs(['--run', '--batch=50']).batch).toBe(50)
    expect(() => parseWorkerArgs(['--run', '--batch=0'])).toThrow()
    expect(() => parseWorkerArgs(['--run', '--batch=51'])).toThrow()
    expect(() => parseWorkerArgs(['--run', '--loop'])).toThrow()
    expect(() => parseWorkerArgs(['--run', '--run'])).toThrow()
    expect(() => parseWorkerArgs(['--run', '--limit=5'])).toThrow()
  })
  test('only the three 0009 functions and the role check are used; no transaction is opened', async () => {
    const outbox = new FakeOutbox(); outbox.add()
    const { client } = await run(outbox, [422])
    expect(new Set(outbox.calls.map((c) => c.fn))).toEqual(new Set(['claim', 'fail']))
    expect(client.closed).toBe(true)
  })
  test('each mail is sent with an idempotency key per outbox id and a reset link on WEB_URL', async () => {
    const outbox = new FakeOutbox(); const id = outbox.add(); const t = outbox.row(id).payload.token
    const { sent } = await run(outbox, [200])
    expect(sent[0]!.headers['Idempotency-Key']).toBe(`vb-mail-outbox-${id}`)
    expect(sent[0]!.body).toMatchObject({ to: EMAIL, from: ENV.MAIL_FROM, subject: 'Reset your VoxBazaar password' })
    expect(sent[0]!.body.html).toContain(`https://staging.example.test/reset-password?token=${t}`)
    expect(outbox.row(id).payload).toEqual({})
  })
})

describe('failures and retries', () => {
  test('a rejected mail is marked with a fixed code, released, and retried on a later run', async () => {
    const outbox = new FakeOutbox(); const id = outbox.add()
    const first = await run(outbox, [422])
    expect(first.code).toBe(0)
    expect(outbox.row(id)).toMatchObject({ lastError: 'provider_rejected_422', claimedAt: null, attempts: 1, sentAt: null })
    expect(first.lines).toContainEqual({ event: 'mail_outbox_failed', outboxId: String(id), code: 'provider_rejected_422', providerStatus: 422 })
    const second = await run(outbox, [200])
    expect(outbox.row(id)).toMatchObject({ attempts: 2, deadAt: null })
    expect(outbox.row(id).sentAt).not.toBeNull()
    expect(second.sent).toHaveLength(1)
  })
  test('after 5 failed attempts the mail is dead and never offered again', async () => {
    const outbox = new FakeOutbox(); const id = outbox.add()
    for (let i = 0; i < 5; i++) await run(outbox, [422])
    expect(outbox.row(id).deadAt).not.toBeNull()
    const after = await run(outbox, [200])
    expect(after.sent).toHaveLength(0)
  })
  test.each([503, 429, 409, 'network'] as const)('provider %s: the batch stops and its mail waits for the lease to expire (backoff)', async (status) => {
    const outbox = new FakeOutbox(); const a = outbox.add(); outbox.add()
    const first = await run(outbox, [status])
    expect(first.code).toBe(2)
    expect(outbox.calls.some((c) => c.fn === 'fail')).toBe(false)
    expect(first.lines.at(-1)).toMatchObject({ status: 'degraded', claimed: 2, deferred: 2, stoppedBy: 'provider_unavailable' })
    // Within the lease nothing is offered again ...
    outbox.now += LEASE_MS - 1000
    expect((await run(outbox, [200])).sent).toHaveLength(0)
    // ... after it, both are offered and sent.
    outbox.now += 2000
    const later = await run(outbox, [200])
    expect(later.sent).toHaveLength(2)
    expect(outbox.row(a).attempts).toBe(2)
  })
  test('409 invalid_idempotent_request is a rejection: fail_outbox with provider_rejected_409_idempotency, body never logged', async () => {
    const outbox = new FakeOutbox(); const id = outbox.add()
    const body = JSON.stringify({ name: 'invalid_idempotent_request', message: `Key reused with a different payload for ${EMAIL}`, statusCode: 409 })
    const { code, lines } = await run(outbox, [{ status: 409, body }])
    expect(code).toBe(0)
    expect(outbox.row(id)).toMatchObject({ lastError: 'provider_rejected_409_idempotency', claimedAt: null, attempts: 1 })
    expect(lines).toContainEqual({ event: 'mail_outbox_failed', outboxId: String(id), code: 'provider_rejected_409_idempotency', providerStatus: 409 })
    expect(JSON.stringify(lines)).not.toContain('Key reused')
    expectRedacted(outbox, lines)
  })
  test.each([
    ['concurrent_idempotent_requests', JSON.stringify({ name: 'concurrent_idempotent_requests', message: `in progress for ${EMAIL}` })],
    ['another 409 name', JSON.stringify({ name: 'conflict', message: 'in progress' })],
    ['a non-JSON 409 body', `provider echoed ${EMAIL} in progress`],
  ])('409 with %s stays deferred: no fail_outbox, offered again after the lease', async (_name, body) => {
    const outbox = new FakeOutbox(); const id = outbox.add()
    const { code, lines } = await run(outbox, [{ status: 409, body }])
    expect(code).toBe(2)
    expect(outbox.calls.some((c) => c.fn === 'fail')).toBe(false)
    expect(outbox.row(id).lastError).toBeNull()
    expect(lines.at(-1)).toMatchObject({ status: 'degraded', deferred: 1, stoppedBy: 'provider_unavailable' })
    expect(JSON.stringify(lines)).not.toContain('in progress')
    expectRedacted(outbox, lines)
  })
  test('sendResendEmail returns only a category and status for 409s, never the body', async () => {
    const send = (body: string) => sendResendEmail({ from: 'a@example.test', to: EMAIL, subject: 's', html: '<p>x</p>' }, { apiKey: API_KEY, fetchImpl: provider([{ status: 409, body }]).fetchImpl })
    expect(await send(JSON.stringify({ name: 'invalid_idempotent_request', message: EMAIL }))).toEqual({ kind: 'rejected', status: 409, reason: 'idempotency' })
    expect(await send(JSON.stringify({ name: 'concurrent_idempotent_requests', message: EMAIL }))).toEqual({ kind: 'retry', status: 409, reason: 'provider' })
    expect(await send('x'.repeat(10_000))).toEqual({ kind: 'retry', status: 409, reason: 'provider' })
  })
  test('a provider timeout is handled: the send is aborted and the mail is deferred, not failed', async () => {
    const r = await sendResendEmail({ from: 'a@example.test', to: EMAIL, subject: 's', html: '<p>x</p>' }, { apiKey: API_KEY, timeoutMs: 20, fetchImpl: provider(['hang']).fetchImpl })
    expect(r).toEqual({ kind: 'retry', status: null, reason: 'timeout' })
    const store = fakeStore([mail()])
    const report = await runMailBatch({ store, send: async () => r, settings: SETTINGS, log: () => {} })
    expect(report).toMatchObject({ status: 'degraded', deferred: 1, stoppedBy: 'provider_unavailable' })
    expect(store.failed).toEqual([])
  })
  test('401/403 stop the batch without burning the mail and fail the run (a key problem)', async () => {
    const outbox = new FakeOutbox(); const id = outbox.add()
    const { code, lines } = await run(outbox, [401])
    expect(code).toBe(1)
    expect(outbox.row(id).lastError).toBeNull()
    expect(lines.at(-1)).toMatchObject({ status: 'failed', stoppedBy: 'provider_unauthorized' })
  })
  test('a late acknowledgement (lease expired during the send) is reported as stale, not as sent', async () => {
    const store = fakeStore([mail()], { completeResult: false })
    const report = await runMailBatch({ store, send: async () => ({ kind: 'sent', status: 200 }), settings: SETTINGS, log: () => {} })
    expect(report).toMatchObject({ status: 'degraded', sent: 0, staleAck: 1 })
  })
  test('no new send starts after the send window, so acknowledgements stay inside the lease', async () => {
    let t = 0
    const store = fakeStore([mail('1'), mail('2')])
    const sends: string[] = []
    const report = await runMailBatch({ store, settings: SETTINGS, log: () => {}, now: () => t,
      send: async (m) => { sends.push(m.to); t += SEND_WINDOW_MS; return { kind: 'sent', status: 200 } } })
    expect(sends).toHaveLength(1)
    expect(report).toMatchObject({ sent: 1, deferred: 1, stoppedBy: 'send_window', status: 'degraded' })
  })
  test('an unknown template or a malformed payload is failed with a code and never sent', async () => {
    const outbox = new FakeOutbox()
    const a = outbox.add('order_confirmed'); const b = outbox.add('password_reset', { token: 'x"><script>' }); const c = outbox.add('password_reset', 'not json')
    const { sent } = await run(outbox, [200])
    expect(sent).toHaveLength(0)
    expect([a, b, c].map((id) => outbox.row(id).lastError)).toEqual(['unknown_template', 'invalid_payload', 'invalid_payload'])
  })
})

describe('logs', () => {
  test('logs hold events, outbox ids and provider status only: no address, subject, body, token or key', async () => {
    const outbox = new FakeOutbox()
    for (let i = 0; i < 4; i++) outbox.add()
    const seen: unknown[] = []
    for (const statuses of [[200], [422], [500], ['network']] as const) seen.push(...(await run(outbox, [...statuses])).lines)
    outbox.now += LEASE_MS + 1000
    seen.push(...(await run(outbox, [200])).lines)
    expect(seen.length).toBeGreaterThan(4)
    for (const line of seen as Record<string, unknown>[]) {
      expect(Object.keys(line).every((k) => ['event', 'outboxId', 'providerStatus', 'code', 'reason', 'status', 'claimed', 'sent', 'rejected', 'deferred', 'staleAck', 'ackFailed', 'stoppedBy', 'durationMs', 'batch', 'intervalMs'].includes(k))).toBe(true)
    }
    expectRedacted(outbox, seen)
  })
})

describe('role and configuration', () => {
  const url = (user: string, host = 'db.example.test') => `postgres://${user}:${encodeURIComponent('Zq8!' + crypto.randomUUID())}@${host}:5432/postgres`
  test.each(['vb_app', 'vb_migrator', 'postgres', 'vb_owner'])('MAIL_WORKER_DATABASE_URL with %s is refused before connecting', (user) => {
    expect(() => loadDatabaseConfig({ NODE_ENV: 'production', MAIL_WORKER_DATABASE_URL: url(user) }, 'mailer')).toThrow('dedicated vb_mailer role')
    expect(() => loadDatabaseConfig({ NODE_ENV: 'development', MAIL_WORKER_DATABASE_URL: url(user, 'localhost') }, 'mailer')).toThrow('dedicated vb_mailer role')
  })
  test('vb_mailer (including the Supabase pooler form) is accepted; the URL must be separate; pool size 1', () => {
    const cfg = loadDatabaseConfig({ NODE_ENV: 'production', MAIL_WORKER_DATABASE_URL: url('vb_mailer.abcdefghij'), DATABASE_POOL_MAX: '8' }, 'mailer')
    expect(cfg).toMatchObject({ purpose: 'mailer', schema: 'voxbazaar', tls: 'verify-full', max: 1 })
    const same = url('vb_mailer')
    expect(() => loadDatabaseConfig({ NODE_ENV: 'production', MAIL_WORKER_DATABASE_URL: same, DATABASE_URL: same }, 'mailer')).toThrow('separate')
    expect(() => loadDatabaseConfig({ NODE_ENV: 'development' }, 'mailer')).toThrow('MAIL_WORKER_DATABASE_URL is required')
  })
  test.each([
    ['vb_app as current user', { role: 'vb_app', session: 'vb_app' }],
    ['a different session user', { session: 'postgres' }],
    ['an elevated membership', { elevated: true }],
    ['missing function grants', { permitted: false }],
    ['direct table privileges', { direct: true }],
    ['a column privilege on mail_outbox', { columns: true }],
  ])('the worker refuses %s and claims nothing', async (_name, change) => {
    const outbox = new FakeOutbox(); outbox.add()
    Object.assign(outbox.role, change)
    await expect(run(outbox, [200])).rejects.toThrow('Mail worker connected role or privileges are unsafe')
    expect(outbox.calls).toEqual([])
  })
  test('without RESEND_API_KEY, mail stays off: one log line, exit 0, no database connection', async () => {
    const outbox = new FakeOutbox(); outbox.add()
    const r = await run(outbox, [200], ['--run'], { ...ENV, RESEND_API_KEY: '' })
    expect(r).toMatchObject({ code: 0, created: 0 })
    expect(r.lines).toEqual([{ event: 'mail_worker_disabled', reason: 'resend_api_key_missing' }])
  })
  test('migration credentials in the environment are refused', async () => {
    await expect(run(new FakeOutbox(), [200], ['--run'], { ...ENV, MIGRATION_DATABASE_URL: 'postgres://vb_migrator@x/y' })).rejects.toThrow('refuses migration credentials')
  })
  test('WEB_URL must be an exact https origin outside local development', () => {
    expect(() => workerSettings({ NODE_ENV: 'production' }, 10)).toThrow('WEB_URL')
    expect(() => workerSettings({ NODE_ENV: 'production', WEB_URL: 'http://staging.example.test' }, 10)).toThrow('WEB_URL')
    expect(() => workerSettings({ NODE_ENV: 'production', WEB_URL: 'https://staging.example.test/path' }, 10)).toThrow('WEB_URL')
    expect(workerSettings({ NODE_ENV: 'production', WEB_URL: 'https://staging.example.test/' }, 10).webUrl).toBe('https://staging.example.test')
    expect(workerSettings({ NODE_ENV: 'development' }, 10).webUrl).toBe('http://localhost:3000')
  })
  test('usage without --run or --loop does nothing', async () => {
    const r = await run(new FakeOutbox(), [200], [])
    expect(r).toMatchObject({ code: 0, created: 0 })
  })
})

describe('loop mode', () => {
  test('full batches continue at once, a quiet outbox waits the interval, failures back off, and it stops on request', async () => {
    const outbox = new FakeOutbox()
    for (let i = 0; i < 3; i++) outbox.add()
    const sleeps: number[] = []
    const lines: Record<string, unknown>[] = []
    let stop = () => {}
    const statuses = [200, 200, 503, 503, 200]
    let i = 0
    const fetchImpl = (async () => new Response('{}', { status: statuses[Math.min(i++, statuses.length - 1)] })) as unknown as typeof fetch
    const code = await main(['--loop', '--batch=2', '--interval-ms=1000'], ENV, {
      createClient: async () => outbox.client(), fetchImpl, log: (l) => lines.push(l),
      onStop: (s) => { stop = s },
      sleep: async (ms) => { sleeps.push(ms); if (sleeps.length === 3) stop(); outbox.now += LEASE_MS + 1000 },
    })
    expect(code).toBe(0)
    // batch 1 (full, 2 sent): no sleep. batch 2 (1 claimed, 503): back off 2000. batch 3 (the deferred mail, 503 again):
    // 4000. batch 4 (the same mail, sent; less than a full batch): sleep the interval, then stop.
    expect(sleeps).toEqual([2000, 4000, 1000])
    expect(outbox.rows.every((r) => r.sentAt != null)).toBe(true)
    expect(lines.at(-1)).toEqual({ event: 'mail_worker_stopped' })
    expectRedacted(outbox, lines)
  })
  test('a rejected API key ends the loop with exit 1', async () => {
    const outbox = new FakeOutbox(); outbox.add()
    const code = await main(['--loop'], ENV, { createClient: async () => outbox.client(), fetchImpl: provider([403]).fetchImpl, log: () => {}, sleep: async () => {} })
    expect(code).toBe(1)
  })
})

test('renderMail escapes nothing it should not and accepts only the reset template', () => {
  const t = token()
  const r = renderMail({ template: 'password_reset', payload: { token: t } }, 'https://staging.example.test')!
  expect(r.html).toContain(`href="https://staging.example.test/reset-password?token=${t}"`)
  expect(renderMail({ template: 'password_reset', payload: JSON.stringify({ token: t }) }, 'https://x.example.test')).not.toBeNull()
  expect(renderMail({ template: 'welcome', payload: { token: t } }, 'https://x.example.test')).toBeNull()
})

// ---------- helpers ----------
const SETTINGS = { from: 'VoxBazaar <mail@staging.example.test>', webUrl: 'https://staging.example.test', batchSize: 10 }
function mail(id = '1'): ClaimedMail { return { id, toEmail: EMAIL, template: 'password_reset', payload: { token: token() }, claimToken: crypto.randomUUID() + ':' + id } }
function fakeStore(mails: ClaimedMail[], opts: { completeResult?: boolean } = {}): MailOutboxStore & { failed: string[] } {
  const failed: string[] = []
  return { failed, claim: async () => mails, complete: async () => opts.completeResult ?? true, fail: async (id) => { failed.push(id) } }
}
