import { describe, expect, test } from 'bun:test'
import { base32Decode, totp } from './helpers/totp'

// Offline check of the test-only TOTP generator against the published RFC 6238 Appendix B vectors (SHA-1 seed).
// The seed is the RFC's public ASCII test key "12345678901234567890", not a credential.
const RFC_SEED_BASE32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

describe('test-only TOTP helper (RFC 6238)', () => {
  test('decodes the RFC seed', () => { expect(base32Decode(RFC_SEED_BASE32).toString('ascii')).toBe('12345678901234567890') })
  test.each([
    [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130'],
  ])('T=%d gives %s (8 digits) and its last 6 digits', (seconds, expected) => {
    expect(totp(RFC_SEED_BASE32, 0, seconds * 1000, 8)).toBe(expected)
    expect(totp(RFC_SEED_BASE32, 0, seconds * 1000)).toBe(expected.slice(2))
  })
  test('offsets move by whole 30-second steps', () => {
    expect(totp(RFC_SEED_BASE32, -1, 89 * 1000, 8)).toBe('94287082')
    expect(totp(RFC_SEED_BASE32, 1, 29 * 1000, 8)).toBe('94287082')
  })
  test('a secret outside the base32 alphabet is refused', () => { expect(() => totp('not-base32!')).toThrow('Invalid base32 secret') })
})
