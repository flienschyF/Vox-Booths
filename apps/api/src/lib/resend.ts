// The one Resend call used by the API (services.sendMail) and the mail outbox worker. Pure: it reads no environment and
// imports no configuration, so the worker can use it without the API's env.ts. It never returns or throws provider text:
// callers get a category and the HTTP status only, so nothing they log can echo a recipient, subject or body.
export const RESEND_ENDPOINT = 'https://api.resend.com/emails'
export const DEFAULT_SEND_TIMEOUT_MS = 10_000

export interface ResendMessage { from: string; to: string; subject: string; html: string }
export interface ResendOptions {
  apiKey: string
  timeoutMs?: number
  /** Resend de-duplicates requests with the same key for a limited window (verify the window in Resend's docs). */
  idempotencyKey?: string
  fetchImpl?: typeof fetch
}
/**
 * sent: accepted (2xx).
 * rejected: the provider refused this message (4xx other than 401, 403, 409 and 429); retrying the same message won't help.
 * unauthorized: 401/403, a configuration problem that affects every message.
 * retry: timeout, network error, 409 (idempotent request still in progress), 429 or 5xx. The outcome may be unknown.
 */
export type ResendResult =
  | { kind: 'sent'; status: number }
  | { kind: 'rejected'; status: number }
  | { kind: 'unauthorized'; status: number }
  | { kind: 'retry'; status: number | null; reason: 'timeout' | 'network' | 'provider' }

export async function sendResendEmail(message: ResendMessage, options: ResendOptions): Promise<ResendResult> {
  const fetchImpl = options.fetchImpl ?? ((input: any, init?: any) => globalThis.fetch(input, init))
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_SEND_TIMEOUT_MS)
  const headers: Record<string, string> = { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' }
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey
  let res: Response
  try {
    res = await fetchImpl(RESEND_ENDPOINT, { method: 'POST', headers, signal: controller.signal, body: JSON.stringify(message) })
  } catch {
    return { kind: 'retry', status: null, reason: controller.signal.aborted ? 'timeout' : 'network' }
  } finally { clearTimeout(timer) }
  // The body is never read into a log; drain it so the connection can be reused.
  try { await res.body?.cancel() } catch { /* ignore */ }
  if (res.ok) return { kind: 'sent', status: res.status }
  if (res.status === 401 || res.status === 403) return { kind: 'unauthorized', status: res.status }
  if (res.status === 409 || res.status === 429 || res.status >= 500) return { kind: 'retry', status: res.status, reason: 'provider' }
  return { kind: 'rejected', status: res.status }
}
