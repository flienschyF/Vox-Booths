// Random identifiers that also work when the site is opened over plain HTTP on a local network.
//
// Browsers expose crypto.randomUUID and crypto.subtle only in secure contexts (HTTPS or http://localhost), but
// crypto.getRandomValues, a cryptographically secure generator, is available everywhere. Both helpers prefer it.
// Only `localId` may fall back to a non-cryptographic value, and only for identifiers that protect nothing.

const webCrypto = (): Crypto | undefined => (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined)

/** RFC 4122 version-4 UUID from a cryptographically secure source, or null when none is available. */
function cryptoUuid(): string | null {
  const c = webCrypto()
  if (typeof c?.randomUUID === 'function') return c.randomUUID()
  if (typeof c?.getRandomValues !== 'function') return null
  const b = c.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40 // version 4
  b[8] = (b[8] & 0x3f) | 0x80 // RFC 4122 variant
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/**
 * Identifier for non-sensitive browser state (bag lifecycle, UI keys). Never throws. Never use it for anything that
 * guards money, sessions or idempotency.
 */
export function localId(): string {
  return cryptoUuid() ?? `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`
}

export const HTTPS_REQUIRED_MESSAGE = 'Checkout and payment testing need a secure connection. Open VoxBazaar over HTTPS (or on http://localhost) to place an order. Nothing was submitted.'

/** Thrown before any request when payment-sensitive browser cryptography is unavailable (plain-HTTP LAN preview). */
export class SecureContextRequiredError extends Error {
  code = 'SECURE_CONTEXT_REQUIRED'
  constructor() { super(HTTPS_REQUIRED_MESSAGE); this.name = 'SecureContextRequiredError' }
}

/** True when the page may run payment-sensitive steps: a secure context with Web Crypto digest and random UUIDs. */
export function hasSecurePaymentCrypto(): boolean {
  const c = webCrypto()
  return (globalThis as any).isSecureContext !== false && typeof c?.subtle?.digest === 'function' && typeof c?.randomUUID === 'function'
}

/** Cryptographically secure UUID for payment-sensitive keys. Fails safely instead of weakening randomness. */
export function secureRandomUUID(): string {
  if (!hasSecurePaymentCrypto()) throw new SecureContextRequiredError()
  return webCrypto()!.randomUUID()
}
