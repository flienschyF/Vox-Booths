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
 * rejected: the provider refused this message (4xx other than 401, 403, 409 and 429), or a 409 named
 *   invalid_idempotent_request (the key was already used with a different payload); retrying the same message won't help.
 * unauthorized: 401/403, a configuration problem that affects every message.
 * retry: timeout, network error, 409 concurrent_idempotent_requests (same key still in progress) or any other 409, 429
 *   or 5xx. The outcome may be unknown.
 */
export type ResendResult =
  | { kind: 'sent'; status: number }
  | { kind: 'rejected'; status: number; reason?: 'idempotency' }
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
  // Only a 409's error "name" is read (to tell an idempotency misuse from a request still in progress). No body is ever
  // returned or logged; other bodies are drained so the connection can be reused.
  if (res.status === 409) {
    const name = await errorName(res)
    if (name === 'invalid_idempotent_request') return { kind: 'rejected', status: 409, reason: 'idempotency' }
    return { kind: 'retry', status: 409, reason: 'provider' }
  }
  try { await res.body?.cancel() } catch { /* ignore */ }
  if (res.ok) return { kind: 'sent', status: res.status }
  if (res.status === 401 || res.status === 403) return { kind: 'unauthorized', status: res.status }
  if (res.status === 429 || res.status >= 500) return { kind: 'retry', status: res.status, reason: 'provider' }
  return { kind: 'rejected', status: res.status }
}

/** The error "name" of a Resend error body, or null. Reads at most 4 KB; never throws; the body itself goes nowhere. */
async function errorName(res: Response): Promise<string | null> {
  try {
    const text = (await res.text()).slice(0, 4096)
    const name = (JSON.parse(text) as { name?: unknown })?.name
    return typeof name === 'string' && /^[a-z_]{1,64}$/.test(name) ? name : null
  } catch { return null }
}
