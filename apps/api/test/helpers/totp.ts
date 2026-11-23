// TEST-ONLY TOTP generator (RFC 6238: HMAC-SHA1, 30-second steps, 6 digits), matching voxbazaar.totp_match (0008).
// Used by the opt-in real-database suite to enrol synthetic staff accounts from the secret that staff_mfa_begin returns.
// The secret never leaves the test process and is never logged.
import { createHmac } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Decode(text: string) {
  let bits = 0, value = 0
  const out: number[] = []
  for (const ch of text.replace(/=+$/, '').toUpperCase()) {
    const i = ALPHABET.indexOf(ch)
    if (i < 0) throw new Error('Invalid base32 secret')
    value = (value << 5) | i; bits += 5
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8 }
  }
  return Buffer.from(out)
}

/** The code for the 30-second step `offsetSteps` away from `now` (milliseconds). */
export function totp(secretBase32: string, offsetSteps = 0, now = Date.now(), digits = 6) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000) + offsetSteps))
  const h = createHmac('sha1', base32Decode(secretBase32)).update(counter).digest()
  const o = h[19]! & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).padStart(digits, '0')
}
