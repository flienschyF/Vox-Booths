import { describe, expect, test } from 'bun:test'
import { loadEnv } from '../src/lib/env'
import { cookie, corsHeaders } from '../src/lib/http'

// Pure configuration checks: no database, network or module mocks. `bun test` runs with NODE_ENV=test.
// Generated per run (never a literal): deployed JWT secrets that are patterned or contain placeholder words are rejected.
const SECRET = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')
const deployed = (nodeEnv: string, extra: Record<string, string> = {}) => ({ NODE_ENV: nodeEnv, JWT_SECRET: SECRET, DATABASE_URL: 'postgres://vb_app:synthetic@db.example.test/postgres', ...extra })
const message = (fn: () => unknown) => { try { fn() } catch (e: any) { return String(e.message) } return '' }

describe('JWT secret', () => {
  test.each(['development', 'test'])('%s may use the local fallback secret', (nodeEnv) => {
    expect(loadEnv({ NODE_ENV: nodeEnv }).jwtSecret).toStartWith('dev-only')
  })
  test.each(['production', 'staging', 'preview'])('%s refuses to start without JWT_SECRET', (nodeEnv) => {
    expect(() => loadEnv({ NODE_ENV: nodeEnv })).toThrow('JWT_SECRET is required')
  })
  test('an unset NODE_ENV is treated as deployed, not as development', () => {
    expect(() => loadEnv({})).toThrow('JWT_SECRET is required')
    expect(loadEnv({ DATABASE_URL: 'postgres://vb_app:synthetic@db.example.test/postgres', JWT_SECRET: SECRET }).nodeEnv).toBe('unset')
  })
  test.each(['dev-only-change-me-dev-only-change-me', 'please-change-me-before-production-0001', 'too-short-secret'])('production rejects the weak secret %s', (secret) => {
    expect(() => loadEnv({ NODE_ENV: 'production', JWT_SECRET: secret })).toThrow('at least 32 characters')
  })
  test('a strong secret is used exactly as configured, so existing tokens stay valid', () => {
    expect(loadEnv(deployed('production')).jwtSecret).toBe(SECRET)
    expect(loadEnv(deployed('staging')).jwtSecret).toBe(SECRET)
  })
  test('errors name the setting but never echo its value', () => {
    const text = message(() => loadEnv({ NODE_ENV: 'staging', JWT_SECRET: 'change-me-hidden-value-4242' }))
    expect(text).toContain('JWT_SECRET'); expect(text).not.toContain('hidden-value-4242')
  })
})

describe('credentialed CORS', () => {
  test.each([['development', {}], ['production', { JWT_SECRET: SECRET }]] as const)('%s rejects a wildcard origin', (nodeEnv, extra) => {
    expect(() => loadEnv({ NODE_ENV: nodeEnv, CORS_ORIGINS: '*', ...extra })).toThrow('cannot contain "*"')
    expect(() => loadEnv({ NODE_ENV: nodeEnv, CORS_ORIGINS: 'https://shop.example.com,null', ...extra })).toThrow('cannot contain "null"')
  })
  test.each(['https://shop.example.com/', 'https://shop.example.com/app', 'shop.example.com', 'ftp://shop.example.com'])('%s is not an exact origin', (origin) => {
    expect(() => loadEnv({ NODE_ENV: 'development', CORS_ORIGINS: origin })).toThrow('exact origins')
  })
  test.each(['production', 'staging'])('%s requires https origins, including for localhost', (nodeEnv) => {
    expect(() => loadEnv(deployed(nodeEnv, { CORS_ORIGINS: 'http://localhost:3000' }))).toThrow('must use https')
    expect(loadEnv(deployed(nodeEnv, { CORS_ORIGINS: 'https://voxbazaar.com, https://www.voxbazaar.com' })).corsOrigins).toEqual(['https://voxbazaar.com', 'https://www.voxbazaar.com'])
  })
  test('deployed environments allow no cross-origin callers unless configured; local keeps its defaults', () => {
    expect(loadEnv(deployed('production')).corsOrigins).toEqual([])
    expect(loadEnv({ NODE_ENV: 'development' }).corsOrigins).toEqual(['http://localhost:3000', 'http://localhost:8081'])
  })
  test('only an exact configured origin is reflected with credentials', () => {
    expect(corsHeaders('http://localhost:3000')).toMatchObject({ 'Access-Control-Allow-Origin': 'http://localhost:3000', 'Access-Control-Allow-Credentials': 'true' })
    for (const origin of ['https://evil.example', '*', 'null', 'http://localhost:3000.evil.example', null]) expect(corsHeaders(origin)).toEqual({})
  })
})

describe('refresh cookie', () => {
  test('deployed defaults are Secure and SameSite=None; local defaults stay Lax over http', () => {
    expect(loadEnv(deployed('production'))).toMatchObject({ cookieSecure: true, cookieSameSite: 'None' })
    expect(loadEnv({ NODE_ENV: 'development' })).toMatchObject({ cookieSecure: false, cookieSameSite: 'Lax' })
  })
  test.each(['production', 'staging'])('%s refuses COOKIE_SECURE=false', (nodeEnv) => {
    expect(() => loadEnv(deployed(nodeEnv, { COOKIE_SECURE: 'false', COOKIE_SAMESITE: 'Lax' }))).toThrow('COOKIE_SECURE must be true')
  })
  test('SameSite=None without Secure is refused, even locally', () => {
    expect(() => loadEnv({ NODE_ENV: 'development', COOKIE_SAMESITE: 'None' })).toThrow('requires COOKIE_SECURE=true')
    expect(loadEnv({ NODE_ENV: 'development', COOKIE_SAMESITE: 'None', COOKIE_SECURE: 'true' }).cookieSameSite).toBe('None')
  })
  test('invalid values fail instead of silently falling back; case is normalized', () => {
    expect(() => loadEnv({ NODE_ENV: 'development', COOKIE_SAMESITE: 'sometimes' })).toThrow('COOKIE_SAMESITE must be')
    expect(() => loadEnv({ NODE_ENV: 'development', COOKIE_SECURE: 'yes' })).toThrow('COOKIE_SECURE must be true or false')
    expect(loadEnv(deployed('staging', { COOKIE_SAMESITE: 'lax' })).cookieSameSite).toBe('Lax')
  })
  test('the refresh cookie stays httpOnly and scoped to /api/auth', () => {
    const value = cookie('vb_refresh', 'token-value', 60)
    expect(value).toContain('HttpOnly'); expect(value).toContain('Path=/api/auth'); expect(value).toContain('SameSite=Lax')
  })
})

describe('test-only payment override', () => {
  test.each(['production', 'staging'])('%s ignores ALLOW_UNPAID_TEST_ORDERS', (nodeEnv) => {
    expect(loadEnv(deployed(nodeEnv, { ALLOW_UNPAID_TEST_ORDERS: 'true' })).allowUnpaidTestOrders).toBe(false)
  })
  test('an unset NODE_ENV cannot enable it either; explicit development can', () => {
    expect(loadEnv({ DATABASE_URL: 'postgres://vb_app:synthetic@db.example.test/postgres', JWT_SECRET: SECRET, ALLOW_UNPAID_TEST_ORDERS: 'true' }).allowUnpaidTestOrders).toBe(false)
    expect(loadEnv({ NODE_ENV: 'development', ALLOW_UNPAID_TEST_ORDERS: 'true' }).allowUnpaidTestOrders).toBe(true)
  })
})
