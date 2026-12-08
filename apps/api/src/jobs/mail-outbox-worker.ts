// Mail outbox worker (B2): explicit operator command. Never started by the API or the migration runner.
// Connects as vb_mailer only (MAIL_WORKER_DATABASE_URL) and uses only claim_outbox, complete_outbox and fail_outbox
// (migration 0009). Runbook: docs/MAIL_WORKER_RUNBOOK.md.
//
//   bun --no-env-file src/jobs/mail-outbox-worker.ts --run   [--batch=10]                       one batch, then exit
//   bun --no-env-file src/jobs/mail-outbox-worker.ts --loop  [--batch=10] [--interval-ms=15000]  until SIGTERM/SIGINT
//
// Exit codes: 0 = done (or mail disabled because RESEND_API_KEY is empty), 2 = degraded (some mail deferred or not
// acknowledged), 1 = failed (configuration, role, database, or the provider refused the API key).
import { MAX_BATCH, runMailBatch, type BatchReport, type Log } from '../lib/mail-outbox'

const DEFAULT_FROM = 'VoxBooths <orders@voxbazaar.com>'
const USAGE = 'Usage: bun --no-env-file src/jobs/mail-outbox-worker.ts --run|--loop [--batch=10] [--interval-ms=15000]. Requires MAIL_WORKER_DATABASE_URL (vb_mailer), RESEND_API_KEY, MAIL_FROM and WEB_URL.'

type Env = Record<string, string | undefined>
interface Client { close(options?: { timeout?: number }): Promise<void> }
export interface WorkerDeps {
  createClient?: (env: Env) => Promise<any>
  fetchImpl?: typeof fetch
  log?: Log
  sleep?: (ms: number, stop: () => boolean) => Promise<void>
  onStop?: (stop: () => void) => void
}

export function parseWorkerArgs(args: string[]) {
  const seen = new Set<string>()
  let mode: 'run' | 'loop' | null = null, batch = 10, intervalMs = 15_000
  for (const arg of args) {
    const key = arg.split('=')[0]!
    if (seen.has(key)) throw new Error('Duplicate mail worker argument')
    seen.add(key)
    if (arg === '--run' || arg === '--loop') { if (mode) throw new Error('Choose --run or --loop'); mode = arg === '--run' ? 'run' : 'loop' }
    else if (/^--batch=\d{1,3}$/.test(arg)) batch = Number(arg.slice(8))
    else if (/^--interval-ms=\d{1,7}$/.test(arg)) intervalMs = Number(arg.slice(14))
    else throw new Error('Unknown mail worker argument')
  }
  if (batch < 1 || batch > MAX_BATCH || intervalMs < 1000 || intervalMs > 600_000) throw new Error('Invalid mail worker bounds')
  return { mode, batch, intervalMs }
}

/** WEB_URL becomes the reset link's origin: an exact origin, https outside local development. */
export function workerSettings(e: Env, batchSize: number) {
  const local = e.NODE_ENV === 'development' || e.NODE_ENV === 'test'
  const raw = (e.WEB_URL || (local ? 'http://localhost:3000' : '')).trim().replace(/\/$/, '')
  let url: URL | null = null
  try { url = new URL(raw) } catch { /* reported below */ }
  if (!url || url.origin !== raw || !['http:', 'https:'].includes(url.protocol) || (!local && url.protocol !== 'https:'))
    throw new Error('WEB_URL must be an exact origin, https outside local development')
  const from = (e.MAIL_FROM || DEFAULT_FROM).trim()
  if (!from || /[\r\n]/.test(from)) throw new Error('MAIL_FROM is not valid')
  return { from, webUrl: raw, batchSize }
}

const defaultSleep = (ms: number, stop: () => boolean) => new Promise<void>((resolve) => {
  const started = Date.now()
  const tick = () => (stop() || Date.now() - started >= ms ? resolve() : setTimeout(tick, Math.min(250, ms)))
  tick()
})

export async function main(args = process.argv.slice(2), e: Env = { ...process.env }, deps: WorkerDeps = {}) {
  const log: Log = deps.log ?? ((line) => console.log(JSON.stringify(line)))
  const { mode, batch, intervalMs } = parseWorkerArgs(args)
  if (!mode) { console.log(USAGE); return 0 }

  const apiKey = e.RESEND_API_KEY?.trim() || ''
  if (!apiKey) { log({ event: 'mail_worker_disabled', reason: 'resend_api_key_missing' }); return 0 }
  if (e.MIGRATION_DATABASE_URL) throw new Error('The mail worker refuses migration credentials')
  const settings = workerSettings(e, batch)

  const { sendResendEmail } = await import('../lib/resend')
  const { createMailOutboxStore, assertMailWorkerRole } = await import('../lib/mail-outbox')
  const createClient = deps.createClient ?? (async (env: Env) => {
    const { loadDatabaseConfig } = await import('../lib/database-config')
    const { createDatabaseClient } = await import('../lib/database-client')
    return createDatabaseClient(loadDatabaseConfig(env, 'mailer'), env)
  })
  const sql: Client & any = await createClient(e)
  let stopping = false
  deps.onStop?.(() => { stopping = true })
  const stop = () => stopping
  try {
    await assertMailWorkerRole(sql)
    const store = createMailOutboxStore(sql)
    const send = (message: Parameters<typeof sendResendEmail>[0], idempotencyKey: string) =>
      sendResendEmail(message, { apiKey, idempotencyKey, fetchImpl: deps.fetchImpl })
    const once = () => runMailBatch({ store, send, settings, log, shouldStop: stop })

    if (mode === 'run') {
      const report = await once()
      log({ ...report })
      return exitCode(report)
    }
    log({ event: 'mail_worker_started', batch, intervalMs })
    const sleep = deps.sleep ?? defaultSleep
    let backoffMs = intervalMs
    while (!stopping) {
      const report = await once()
      log({ ...report })
      if (report.stoppedBy === 'provider_unauthorized') return 1   // a key problem: restarting the loop won't help
      if (report.status === 'ok') {
        backoffMs = intervalMs
        if (report.claimed >= batch) continue                     // a full batch: more mail may be waiting
        await sleep(intervalMs, stop)
      } else {
        backoffMs = Math.min(backoffMs * 2, 300_000)
        await sleep(backoffMs, stop)
      }
    }
    log({ event: 'mail_worker_stopped' })
    return 0
  } finally { await sql.close({ timeout: 5 }) }
}

const exitCode = (report: BatchReport) => (report.status === 'ok' ? 0 : report.status === 'degraded' ? 2 : 1)

if (import.meta.main) {
  try {
    process.exitCode = await main(process.argv.slice(2), { ...process.env }, {
      onStop: (stop) => { process.once('SIGTERM', stop); process.once('SIGINT', stop) },
    })
  } catch { console.error(JSON.stringify({ event: 'mail_worker_start_failed' })); process.exitCode = 1 }
}
