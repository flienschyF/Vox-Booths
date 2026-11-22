// Limits and short-lived state for staff MFA enrollment.
// M6: all of this is in memory PER PROCESS. It is not shared between API instances and is lost on restart. The durable
// failure counter belongs in a later database revision of staff_mfa_confirm (M5), which does not count failures today.
// Enrollment tokens are never kept here, only their SHA-256.
// Deployment: the per-IP limits use the connection address (ctx.ip). Behind a proxy or load balancer that address is the
// proxy's, so every user would share one limit. A trusted-proxy setting is required before such a deployment; do not trust
// x-forwarded-for blindly, because a client can send any value in it.
import { createHash } from 'node:crypto'

const WINDOW_MS = 15 * 60 * 1000
const ENROLLMENT_TTL_MS = 72 * 60 * 60 * 1000 // the database token lifetime
export const MAX_ENTRIES = 10_000
export const MAX_WRONG_CODES_PER_TOKEN = 5
export const MAX_BEGIN_PER_IP = 10
export const MAX_CONFIRM_PER_IP = 20

type Counter = { count: number; resetAt: number }
const wrongCodes = new Map<string, Counter>()
const ipAttempts = new Map<string, Counter>()
const enrollments = new Map<string, { userId: string; expiresAt: number }>()

export const tokenKey = (token: string) => createHash('sha256').update(token).digest('hex')

function makeRoom<T extends object>(map: Map<string, T>) {
  if (map.size < MAX_ENTRIES) return
  const now = Date.now()
  for (const [key, value] of map) if (((value as any).resetAt ?? (value as any).expiresAt) <= now) map.delete(key)
  while (map.size >= MAX_ENTRIES) map.delete(map.keys().next().value as string)
}

/** Counts one attempt in the current 15-minute window; false when the limit is already used up. */
function take(map: Map<string, Counter>, key: string, max: number) {
  const now = Date.now(), current = map.get(key)
  if (!current || current.resetAt <= now) { makeRoom(map); map.set(key, { count: 1, resetAt: now + WINDOW_MS }); return true }
  if (current.count >= max) return false
  current.count++
  return true
}

export const allowBeginFromIp = (ip: string) => take(ipAttempts, `begin:${ip}`, MAX_BEGIN_PER_IP)
export const allowConfirmFromIp = (ip: string) => take(ipAttempts, `confirm:${ip}`, MAX_CONFIRM_PER_IP)

/**
 * Reserved before the database call, so parallel guesses cannot pass the limit together. A live counter is never evicted:
 * when the table is full of them a new token is refused (429), so made-up tokens cannot reset a real token's limit.
 */
export function reserveCodeAttempt(key: string) {
  const now = Date.now(), current = wrongCodes.get(key)
  if (current && current.resetAt > now) {
    if (current.count >= MAX_WRONG_CODES_PER_TOKEN) return false
    current.count++
    return true
  }
  wrongCodes.delete(key)
  if (wrongCodes.size >= MAX_ENTRIES) {
    for (const [k, counter] of wrongCodes) if (counter.resetAt <= now) wrongCodes.delete(k)
    if (wrongCodes.size >= MAX_ENTRIES) return false
  }
  wrongCodes.set(key, { count: 1, resetAt: now + WINDOW_MS })
  return true
}
/** The attempt was not a wrong code (for example the token was refused or the database failed). An unused counter is removed. */
export function releaseCodeAttempt(key: string) {
  const current = wrongCodes.get(key)
  if (current && --current.count <= 0) wrongCodes.delete(key)
}

export function rememberEnrollment(key: string, userId: string) {
  makeRoom(enrollments)
  enrollments.set(key, { userId, expiresAt: Date.now() + ENROLLMENT_TTL_MS })
}

/** Ends the token's state and returns who began it. Unknown after a restart or on another API instance (M6). */
export function finishEnrollment(key: string) {
  const entry = enrollments.get(key)
  enrollments.delete(key); wrongCodes.delete(key)
  return entry && entry.expiresAt > Date.now() ? entry.userId : undefined
}

export function resetMfaEnrollmentState() { wrongCodes.clear(); ipAttempts.clear(); enrollments.clear() }
