// Mail outbox worker (B2). It uses ONLY the three functions migration 0009 grants to vb_mailer:
//   claim_outbox(p_limit integer) RETURNS TABLE (id bigint, to_email text, template text, payload jsonb, claim_token text)
//   complete_outbox(p_id bigint, p_claim_token text) RETURNS boolean
//   fail_outbox(p_id bigint, p_claim_token text, p_error text) RETURNS void
// The functions are always called by their schema-qualified names (voxbazaar.*). No table is read or written directly. Each call runs on its own in autocommit, so a claim is committed (and its
// 5-minute lease starts) before any mail is sent.
//
// Logs carry the event, the outbox id and the provider status only: never the recipient, subject, body, reset token,
// claim token or provider response text. The error text stored by fail_outbox is a fixed code for the same reason.
import { html, mailLayout, mailSubject } from './mail-html'
import type { ResendMessage, ResendResult } from './resend'

/** 0009: claims are leased for 5 minutes with a hard expiry; a late complete or fail is refused. */
export const LEASE_MS = 5 * 60_000
/** Stop starting new sends this long after the claim, so every acknowledgement lands inside the lease. */
export const SEND_WINDOW_MS = 4 * 60_000
/** claim_outbox clamps its limit to 1..50. */
export const MAX_BATCH = 50

export interface ClaimedMail { id: string; toEmail: string; template: string; payload: unknown; claimToken: string }
export interface MailOutboxStore {
  claim(limit: number): Promise<ClaimedMail[]>
  complete(id: string, claimToken: string): Promise<boolean>
  fail(id: string, claimToken: string, errorCode: string): Promise<void>
}
export type SendMail = (message: ResendMessage, idempotencyKey: string) => Promise<ResendResult>
export interface MailWorkerSettings { from: string; webUrl: string; batchSize: number }
export type Log = (line: Record<string, unknown>) => void

export interface BatchReport {
  event: 'mail_outbox_batch'
  status: 'ok' | 'degraded' | 'failed'
  claimed: number; sent: number; rejected: number; deferred: number; staleAck: number; ackFailed: number
  /** Set when the run stopped early: provider_unavailable, provider_unauthorized, send_window, or stopping. */
  stoppedBy?: string
  durationMs: number
}

// ---------- Templates ----------
// 0009 only allows the template 'password_reset' (CHECK mail_outbox_template). Anything else is failed, never sent.
const TOKEN = /^[A-Za-z0-9_\-.~+/=]{16,256}$/
export function renderMail(mail: Pick<ClaimedMail, 'template' | 'payload'>, webUrl: string): { subject: string; html: string } | null {
  if (mail.template !== 'password_reset') return null
  const payload = typeof mail.payload === 'string' ? safeJson(mail.payload) : mail.payload
  const token = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).token : undefined
  if (typeof token !== 'string' || !TOKEN.test(token)) return null
  const link = `${webUrl}/reset-password?token=${encodeURIComponent(token)}`
  return {
    subject: mailSubject('Reset your VoxBooths password'),
    html: mailLayout('Reset your password', html`<p><a href="${link}">Choose a new password</a>. This link expires in 1 hour. If you didn’t ask for this, ignore this email.</p>`, webUrl),
  }
}
const safeJson = (text: string) => { try { return JSON.parse(text) } catch { return null } }

// ---------- One batch ----------
export async function runMailBatch(opts: {
  store: MailOutboxStore; send: SendMail; settings: MailWorkerSettings; log: Log
  now?: () => number; shouldStop?: () => boolean
}): Promise<BatchReport> {
  const now = opts.now ?? Date.now
  const started = now()
  const report: BatchReport = { event: 'mail_outbox_batch', status: 'ok', claimed: 0, sent: 0, rejected: 0, deferred: 0, staleAck: 0, ackFailed: 0, durationMs: 0 }
  const finish = () => { report.durationMs = Math.max(0, now() - started); return report }

  let mails: ClaimedMail[]
  try { mails = await opts.store.claim(opts.settings.batchSize) }
  catch { opts.log({ event: 'mail_outbox_claim_failed' }); report.status = 'failed'; return finish() }
  // The claim's lease is measured from before the call, which is never later than the database's own claim time.
  const deadline = started + SEND_WINDOW_MS
  report.claimed = mails.length
  if (mails.length > opts.settings.batchSize) opts.log({ event: 'mail_outbox_claim_over_limit', claimed: mails.length })

  for (let i = 0; i < mails.length; i++) {
    const mail = mails[i]!
    if (opts.shouldStop?.()) { report.stoppedBy = 'stopping'; report.deferred += mails.length - i; break }
    if (now() >= deadline) { report.stoppedBy = 'send_window'; report.deferred += mails.length - i; break }

    const rendered = renderMail(mail, opts.settings.webUrl)
    if (!rendered) {
      await failMail(opts, report, mail, mail.template === 'password_reset' ? 'invalid_payload' : 'unknown_template')
      continue
    }
    const result = await opts.send({ from: opts.settings.from, to: mail.toEmail, ...rendered }, `vb-mail-outbox-${mail.id}`)
    if (result.kind === 'sent') {
      let acknowledged = false
      try { acknowledged = await opts.store.complete(mail.id, mail.claimToken) }
      catch { report.ackFailed++; opts.log({ event: 'mail_outbox_ack_failed', outboxId: mail.id, providerStatus: result.status }); continue }
      if (acknowledged) { report.sent++; opts.log({ event: 'mail_outbox_sent', outboxId: mail.id, providerStatus: result.status }) }
      else { report.staleAck++; opts.log({ event: 'mail_outbox_ack_stale', outboxId: mail.id, providerStatus: result.status }) }
      continue
    }
    if (result.kind === 'rejected') { await failMail(opts, report, mail, `provider_rejected_${result.status}${result.reason === 'idempotency' ? '_idempotency' : ''}`, result.status); continue }
    // Unauthorized (a key problem) or unavailable (timeout, network, a 409 other than invalid_idempotent_request, 429, 5xx): stop this batch. This mail and the
    // rest of the batch keep their leases and are offered again when the leases expire (5 minutes): that is the backoff.
    // fail_outbox is not called for them, because it would release them at once (0009 has no retry delay).
    report.deferred += mails.length - i
    report.stoppedBy = result.kind === 'unauthorized' ? 'provider_unauthorized' : 'provider_unavailable'
    opts.log({ event: result.kind === 'unauthorized' ? 'mail_outbox_provider_unauthorized' : 'mail_outbox_send_deferred', outboxId: mail.id, providerStatus: result.status, ...(result.kind === 'retry' ? { reason: result.reason } : {}) })
    break
  }
  if (report.stoppedBy === 'provider_unauthorized') report.status = 'failed'
  else if (report.deferred || report.ackFailed || report.staleAck) report.status = 'degraded'
  return finish()
}

async function failMail(opts: { store: MailOutboxStore; log: Log }, report: BatchReport, mail: ClaimedMail, code: string, providerStatus?: number) {
  report.rejected++
  try { await opts.store.fail(mail.id, mail.claimToken, code) }
  catch { report.ackFailed++; opts.log({ event: 'mail_outbox_ack_failed', outboxId: mail.id, ...(providerStatus ? { providerStatus } : {}) }); return }
  opts.log({ event: 'mail_outbox_failed', outboxId: mail.id, code, ...(providerStatus ? { providerStatus } : {}) })
}

// ---------- Database side (Bun SQL; autocommit, no transactions) ----------
type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<any[]>

/** Refuses any session that is not exactly vb_mailer with only the 0009 grants (no table or column privilege on mail_outbox). */
export async function assertMailWorkerRole(sql: Sql) {
  const [r] = await sql`select current_user as role, session_user as session,
    exists(select 1 from pg_roles r where (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication
      or r.rolname in ('vb_owner','vb_migrator','vb_app','postgres')) and pg_has_role(current_user, r.oid, 'MEMBER')) as elevated,
    has_function_privilege(current_user, 'voxbazaar.claim_outbox(integer)', 'EXECUTE')
      and has_function_privilege(current_user, 'voxbazaar.complete_outbox(bigint, text)', 'EXECUTE')
      and has_function_privilege(current_user, 'voxbazaar.fail_outbox(bigint, text, text)', 'EXECUTE') as permitted,
    has_table_privilege(current_user, 'voxbazaar.mail_outbox', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE') as direct,
    has_any_column_privilege(current_user, 'voxbazaar.mail_outbox', 'SELECT, INSERT, UPDATE, REFERENCES') as columns`
  if (!r || r.role !== 'vb_mailer' || r.session !== 'vb_mailer' || r.elevated || !r.permitted || r.direct || r.columns)
    throw new Error('Mail worker connected role or privileges are unsafe')
}

export function createMailOutboxStore(sql: Sql): MailOutboxStore {
  return {
    async claim(limit) {
      const rows = await sql`select id, to_email, template, payload, claim_token from voxbazaar.claim_outbox(${limit}::integer)`
      return rows.map((r: any) => ({ id: String(r.id), toEmail: String(r.to_email), template: String(r.template), payload: r.payload, claimToken: String(r.claim_token) }))
    },
    async complete(id, claimToken) {
      const [r] = await sql`select voxbazaar.complete_outbox(${id}::bigint, ${claimToken}) as ok`
      return r?.ok === true
    },
    async fail(id, claimToken, errorCode) {
      await sql`select voxbazaar.fail_outbox(${id}::bigint, ${claimToken}, ${errorCode})`
    },
  }
}
