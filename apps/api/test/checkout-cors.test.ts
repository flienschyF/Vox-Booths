import { describe, expect, test } from 'bun:test'
import { corsHeaders } from '../src/lib/http'
import { env } from '../src/lib/env'

describe('checkout CORS (pure; no server or provider)', () => {
  test('approved origins can send the idempotency header with credentials', () => {
    const headers = corsHeaders(env.corsOrigins[0])
    expect(headers['Access-Control-Allow-Headers'].toLowerCase().split(/,\s*/)).toContain('idempotency-key')
    expect(headers['Access-Control-Allow-Credentials']).toBe('true')
    expect(headers['Access-Control-Allow-Origin']).toBe(env.corsOrigins[0])
  })
  test('an unapproved origin receives no access allowance', () => {
    expect(corsHeaders('https://unapproved.example.test')).toEqual({})
    expect(corsHeaders(null)).toEqual({})
  })
  test('a wildcard can never reflect a credentialed origin, even with malformed injected configuration', () => {
    const previous = env.corsOrigins
    try { env.corsOrigins = ['*']; expect(corsHeaders('https://unapproved.example.test')).toEqual({}) }
    finally { env.corsOrigins = previous }
  })
})
