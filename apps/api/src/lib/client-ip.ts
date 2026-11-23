// The client address used by per-IP rate limits. A client can send any X-Forwarded-For value, so the header is read only
// when TRUSTED_PROXY_HOPS says how many proxies in front of the API append to it. Each proxy adds the address it saw on
// the right, which makes the entry that many places from the right the last one a trusted proxy wrote.
import { isIP } from 'node:net'

/** Empty means 0. Returns null for anything but a whole number, so the API refuses to start on a bad value. */
export function parseTrustedProxyHops(value: string | undefined) {
  const text = value?.trim() || '0'
  const hops = /^\d+$/.test(text) ? Number(text) : NaN
  return Number.isSafeInteger(hops) ? hops : null
}

/** Falls back to the socket address (or 'local' without a server) when the header has no valid entry at that position. */
export function clientIp(req: Request, socketAddress: string | null | undefined, trustedProxyHops = 0) {
  const direct = socketAddress || 'local'
  if (trustedProxyHops <= 0) return direct
  const chain = (req.headers.get('x-forwarded-for') || '').split(',').map((entry) => entry.trim())
  const entry = chain[chain.length - trustedProxyHops]
  return entry && isIP(entry) ? entry : direct
}
