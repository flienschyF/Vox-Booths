// Minimal web-standard router (Request → Response). No framework dependency.
import { env } from './env'

/** `reason` is an optional machine-readable cause for clients (additive to the `{ field, message }` contract). */
export type ErrorDetail = { field: string; message: string; reason?: string }
export class ApiError extends Error {
  /** `headers` are added to the error response (for example Retry-After on a 429). */
  constructor(public status: number, public code: string, message: string, public details?: ErrorDetail[], public headers?: Record<string, string>) { super(message) }
}
export const fail = (status: number, code: string, message: string, details?: ErrorDetail[]): never => { throw new ApiError(status, code, message, details) }
export const invalid = (details: { field: string; message: string }[]): never => fail(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', details)
export const notFound = (what = 'Resource'): never => fail(404, 'NOT_FOUND', `${what} not found`)

export interface Ctx {
  req: Request
  url: URL
  params: Record<string, string>
  query: URLSearchParams
  body: any
  ip: string
  cookies: Record<string, string>
  setCookie: string[]
  /** Set when the response carries a one-time credential: answered with `Cache-Control: no-store`. */
  noStore?: boolean
  /** Optional Cache-Control for a successful response (for example content that Marketplace Admin can change). */
  cacheControl?: string
}
type Handler = (ctx: Ctx) => Promise<unknown> | unknown
interface Route { method: string; parts: string[]; handler: Handler }

export class Router {
  routes: Route[] = []
  add(method: string, path: string, handler: Handler) { this.routes.push({ method, parts: path.split('/').filter(Boolean), handler }); return this }
  get(p: string, h: Handler) { return this.add('GET', p, h) }
  post(p: string, h: Handler) { return this.add('POST', p, h) }
  put(p: string, h: Handler) { return this.add('PUT', p, h) }
  patch(p: string, h: Handler) { return this.add('PATCH', p, h) }
  delete(p: string, h: Handler) { return this.add('DELETE', p, h) }
  match(method: string, pathname: string) {
    const segs = pathname.split('/').filter(Boolean)
    let methodMismatch = false
    for (const r of this.routes) {
      if (r.parts.length !== segs.length) continue
      const params: Record<string, string> = {}
      let ok = true
      for (let i = 0; i < segs.length; i++) {
        if (r.parts[i].startsWith(':')) params[r.parts[i].slice(1)] = decodeURIComponent(segs[i])
        else if (r.parts[i] !== segs[i]) { ok = false; break }
      }
      if (!ok) continue
      if (r.method !== method) { methodMismatch = true; continue }
      return { handler: r.handler, params }
    }
    return methodMismatch ? 'method' : null
  }
}

export const parseCookies = (h: string | null) =>
  Object.fromEntries((h || '').split(';').map((c) => c.trim()).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))] }))

export const cookie = (name: string, value: string, maxAgeSec: number, path: '/api/auth' | '/api/admin' = '/api/auth') =>
  `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; SameSite=${env.cookieSameSite}; Max-Age=${maxAgeSec}${env.cookieSecure ? '; Secure' : ''}`

/** Cookie sessions need a trusted browser origin; CORS alone cannot prevent a simple POST mutation. */
export function requireCookieOrigin(ctx: Ctx) {
  const origin = ctx.req.headers.get('origin')
  let webOrigin: string | undefined
  try { webOrigin = new URL(env.webUrl).origin } catch { /* Invalid configuration cannot grant trust. */ }
  if (!origin || origin === 'null' || ![ctx.url.origin, webOrigin, ...env.corsOrigins].includes(origin))
    fail(403, 'CSRF_ORIGIN_REJECTED', 'This session request must come from a trusted VoxBazaar site.')
}

// Credentials are always allowed, so only exact configured origins are reflected (env.ts rejects '*').
export function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && env.corsOrigins.includes(origin)
  return allowed
    ? { 'Access-Control-Allow-Origin': origin!, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key', 'Access-Control-Expose-Headers': 'Retry-After', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', Vary: 'Origin' }
    : {}
}

export const json = (status: number, payload: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } })

/** Wraps a handler result in the {data, meta} envelope unless it is already a Response. */
export const ok = (data: unknown, meta?: Record<string, unknown>) => ({ __envelope: true, data, meta })
