// Offline only: no SQL client is constructed except where a refusal is expected before construction.
// Ported from the C4 snapshot (security/ui-prepush-hardening) onto the integrated database-config architecture.
import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { rootCertificates } from 'node:tls'
import { loadDatabaseConfig } from '../src/lib/database-config'
import { assertConnectionSafety, createDatabaseClient, databaseOptions, decodeCaFromEnvironment, isSupabaseHost, readCaCertificates, resolveCaCertificates } from '../src/lib/database-client'
import { isObviousWeakSecret } from '../src/lib/credential-strength'
import { loadEnv } from '../src/lib/env'

const strong = () => randomBytes(24).toString('hex')
const message = (fn: () => unknown) => { try { fn() } catch (e: any) { return String(e?.message) } return '' }
const PASSWORD = strong()
const deployed = { NODE_ENV: 'staging', DATABASE_URL: `postgres://vb_app:${PASSWORD}@db.example.test/postgres` }
const supabase = { NODE_ENV: 'staging', DATABASE_CONNECTION_MODE: 'session',
  DATABASE_URL: `postgres://vb_app.synthetic:${PASSWORD}@aws-0-us-east-2.pooler.supabase.com:5432/postgres` }
const ABSOLUTE_CA = process.platform === 'win32' ? 'C:\\synthetic\\supabase-root.crt' : '/synthetic/supabase-root.crt'
const CA_PEM = rootCertificates[0]!

describe('percent-encoded database credentials', () => {
  test.each([['?', 'a?b'], ['/', 'a/b'], ['#', 'a#b']])('an unencoded %s in the password is reported as an encoding problem', (_, password) => {
    const url = 'postgresql://vb_app:DO_NOT_ECHO' + password + '@db.example.test:5432/postgres'
    const text = message(() => loadDatabaseConfig({ ...deployed, DATABASE_URL: url }))
    expect(text).toContain('percent-encoded')
    expect(text).not.toContain('DO_NOT_ECHO'); expect(text).not.toContain('db.example.test')
  })
  test('the same password percent-encoded is accepted and decoded unchanged', () => {
    const raw = 'Aa1?/#@:' + strong()
    const config = loadDatabaseConfig({ ...deployed, DATABASE_URL: 'postgres://vb_app:' + encodeURIComponent(raw) + '@db.example.test/postgres' })
    expect(decodeURIComponent(new URL(config.url).password)).toBe(raw)
  })
  test('an @ inside the database path or query is also refused rather than misparsed', () => {
    expect(() => loadDatabaseConfig({ ...deployed, DATABASE_URL: 'postgres://vb_app:x@db.example.test/postgres?sslmode=verify-full@evil' })).toThrow('percent-encoded')
  })
})

describe('obvious weak secrets', () => {
  test.each(['a'.repeat(40), 'x7'.repeat(20), 'abcdefghijklmnopqrstuvwxyz0123456789ab', '9876543210fedcba9876543210fedcba',
    'qwertyuiopasdfghjklzxcvbnmqwertyuiop', 'correct horse battery staple and more', 'my-production-password-2026-xyz-123',
    'VoxBazaar-JWT-signing-key-2026-0000', 'please-replace-me-before-launch-0001', 'synthetic-unit-only-synthetic-unit'])('%s is weak', value => {
    expect(isObviousWeakSecret(value)).toBe(true)
  })
  test('random generator output is not flagged', () => {
    for (let i = 0; i < 50; i++) expect(isObviousWeakSecret(strong())).toBe(false)
    expect(isObviousWeakSecret(crypto.randomUUID() + crypto.randomUUID())).toBe(false)
  })
  test.each(['production', 'staging', 'preview'])('%s refuses a 32+ character but patterned JWT secret without echoing it', nodeEnv => {
    const secret = 'jwt-secret-for-voxbazaar-DO_NOT_ECHO'
    const text = message(() => loadEnv({ NODE_ENV: nodeEnv, JWT_SECRET: secret, DATABASE_URL: deployed.DATABASE_URL }))
    expect(text).toContain('JWT_SECRET'); expect(text).not.toContain('DO_NOT_ECHO')
  })
  test('a random JWT secret is accepted and used exactly; local development keeps its fallback', () => {
    const secret = strong()
    expect(loadEnv({ NODE_ENV: 'production', JWT_SECRET: secret, DATABASE_URL: deployed.DATABASE_URL }).jwtSecret).toBe(secret)
    expect(loadEnv({ NODE_ENV: 'development' }).jwtSecret).toStartWith('dev-only')
  })
})

describe('connection-time credential checks', () => {
  test.each(['synthetic', 'short-pass-1', 'postgres-postgres-postgres', 'abcdefghijklmnopqrstu', 'Zz9'.repeat(8)])('deployed password %s is refused without echoing it', password => {
    const config = loadDatabaseConfig({ ...deployed, DATABASE_URL: `postgres://vb_app:${password}@db.example.test/postgres` })
    const text = message(() => assertConnectionSafety(config, deployed))
    expect(text).toContain('at least 16 random characters')
    expect(text).not.toContain(password); expect(text).not.toContain('db.example.test')
  })
  test('a remote target under NODE_ENV=test is held to the same password rule', () => {
    const env = { ...deployed, NODE_ENV: 'test', DATABASE_URL: 'postgres://vb_app:synthetic@db.example.test/postgres' }
    expect(() => assertConnectionSafety(loadDatabaseConfig(env), env)).toThrow('16 random characters')
  })
  test('the migration role is checked too', () => {
    const env = { ...deployed, MIGRATION_DATABASE_URL: 'postgres://vb_migrator:synthetic@db.example.test/postgres' }
    expect(() => assertConnectionSafety(loadDatabaseConfig(env, 'migration'), env)).toThrow('16 random characters')
  })
  test('a strong random password passes', () => {
    expect(() => assertConnectionSafety(loadDatabaseConfig(deployed), deployed)).not.toThrow()
  })
  test.each(['localhost', '127.0.0.1', '[::1]'])('explicit local loopback %s keeps working with simple development passwords', host => {
    const env = { NODE_ENV: 'development', DATABASE_URL: `postgres://postgres:postgres@${host}:5432/voxbazaar` }
    expect(() => assertConnectionSafety(loadDatabaseConfig(env), env)).not.toThrow()
    expect(() => assertConnectionSafety(loadDatabaseConfig({ NODE_ENV: 'development' }), { NODE_ENV: 'development' })).not.toThrow()
  })
  test('createDatabaseClient refuses before constructing a client and never echoes the URL', () => {
    const env = { ...deployed, DATABASE_URL: 'postgres://vb_app:DO_NOT_ECHO@db.example.test/postgres' }
    const text = message(() => createDatabaseClient(loadDatabaseConfig(env), env))
    expect(text).toContain('Unsafe database connection')
    expect(text).not.toContain('DO_NOT_ECHO'); expect(text).not.toContain('db.example.test')
  })
})

describe('TLS trust checks', () => {
  test.each(['db.abcdefghijklmnopqrst.supabase.co', 'aws-0-us-east-2.pooler.supabase.com', 'project.supabase.net'])('%s is recognised as Supabase', host => {
    expect(isSupabaseHost(host)).toBe(true)
  })
  test.each(['db.example.test', 'supabase.com.evil.test', 'notsupabase.co', 'localhost'])('%s is not treated as Supabase', host => {
    expect(isSupabaseHost(host)).toBe(false)
  })
  test('Supabase connections require the Supabase root CA file', () => {
    expect(() => assertConnectionSafety(loadDatabaseConfig(supabase), supabase)).toThrow('DATABASE_SSL_CA_FILE')
    const withCa = { ...supabase, DATABASE_SSL_CA_FILE: ABSOLUTE_CA }
    expect(() => assertConnectionSafety(loadDatabaseConfig(withCa), withCa)).not.toThrow()
  })
  test('offline configuration and hosted planning are unaffected: loadDatabaseConfig alone still accepts the URL', () => {
    expect(loadDatabaseConfig(supabase)).toMatchObject({ mode: 'session', tls: 'verify-full', schema: 'voxbazaar' })
  })
  test('NODE_TLS_REJECT_UNAUTHORIZED=0 is refused whenever certificates must be verified', () => {
    const env = { ...deployed, NODE_TLS_REJECT_UNAUTHORIZED: '0' }
    expect(() => assertConnectionSafety(loadDatabaseConfig(env), env)).toThrow('NODE_TLS_REJECT_UNAUTHORIZED')
    const local = { NODE_ENV: 'development', NODE_TLS_REJECT_UNAUTHORIZED: '0' }
    expect(() => assertConnectionSafety(loadDatabaseConfig(local), local)).not.toThrow()
  })
  test('a validated CA bundle is passed to the driver as text with strict verification', () => {
    const config = loadDatabaseConfig({ ...deployed, DATABASE_SSL_CA_FILE: ABSOLUTE_CA })
    expect(databaseOptions(config, CA_PEM).tls).toMatchObject({ rejectUnauthorized: true, serverName: 'db.example.test', ca: CA_PEM })
  })
})

describe('CA certificate file validation', () => {
  test('a PEM CA bundle is accepted', () => {
    expect(readCaCertificates(ABSOLUTE_CA, () => CA_PEM + '\n' + rootCertificates[1]!)).toContain('BEGIN CERTIFICATE')
  })
  test('relative paths are refused before reading', () => {
    let read = false
    expect(() => readCaCertificates('relative-ca.pem', () => { read = true; return CA_PEM })).toThrow('absolute path')
    expect(read).toBe(false)
  })
  test.each(['ENOENT', 'EACCES', 'EIO'])('filesystem failure %s is reported without the path or error text', code => {
    const text = message(() => readCaCertificates(ABSOLUTE_CA, () => { throw Object.assign(new Error('PRIVATE_PATH_AND_SECRET'), { code }) }))
    expect(text).toContain('cannot be read')
    expect(text).not.toContain('PRIVATE_PATH_AND_SECRET'); expect(text).not.toContain('synthetic')
  })
  test.each(['', 'not a certificate', '-----BEGIN CERTIFICATE-----broken-----END CERTIFICATE-----',
    CA_PEM + '\n-----BEGIN PRIVATE KEY-----\nDO_NOT_ECHO\n-----END PRIVATE KEY-----'])('invalid CA material is refused without its contents (%#)', contents => {
    const text = message(() => readCaCertificates(ABSOLUTE_CA, () => contents))
    expect(text).toContain('PEM CA certificates')
    expect(text).not.toContain('DO_NOT_ECHO'); expect(text).not.toContain('BEGIN')
  })
})

// DATABASE_SSL_CA_B64 exists for hosts that provide environment variables but no writable file
// (Railway). A file path keeps working unchanged for local development.
describe('CA certificates from DATABASE_SSL_CA_B64', () => {
  const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64')

  test('a base64 PEM bundle is decoded and accepted', () => {
    expect(decodeCaFromEnvironment(b64(CA_PEM))).toBe(CA_PEM)
  })
  test('several certificates survive the round trip, and whitespace in the pasted value is tolerated', () => {
    const bundle = CA_PEM + '\n' + rootCertificates[1]!
    const wrapped = b64(bundle).replace(/(.{40})/g, '$1\n')
    expect(decodeCaFromEnvironment(' \n' + wrapped + '\n ')).toBe(bundle)
  })
  test('it is validated exactly as strictly as a file: a private key is refused', () => {
    const text = message(() => decodeCaFromEnvironment(b64(CA_PEM + '\n-----BEGIN PRIVATE KEY-----\nDO_NOT_ECHO\n-----END PRIVATE KEY-----')))
    expect(text).toContain('PEM CA certificates')
    expect(text).not.toContain('DO_NOT_ECHO'); expect(text).not.toContain('BEGIN')
  })
  test.each([['pasted PEM instead of base64', CA_PEM], ['a quoted value', '"QUJD"'], ['empty', '   ']])
    ('%s is refused as not base64, without echoing it', (_, value) => {
    const text = message(() => decodeCaFromEnvironment(value))
    expect(text).toContain('must be base64')
    expect(text).not.toContain('BEGIN'); expect(text).not.toContain('QUJD')
  })
  test('base64 of something that is not a certificate is refused without its contents', () => {
    const text = message(() => decodeCaFromEnvironment(b64('DO_NOT_ECHO not a certificate')))
    expect(text).toContain('PEM CA certificates')
    expect(text).not.toContain('DO_NOT_ECHO')
  })

  test('the environment bundle is used, and takes precedence over a configured file', () => {
    const e = { ...supabase, DATABASE_SSL_CA_FILE: ABSOLUTE_CA, DATABASE_SSL_CA_B64: b64(CA_PEM) }
    // The path in ABSOLUTE_CA does not exist, so reading the file would have thrown instead.
    expect(resolveCaCertificates(loadDatabaseConfig(e), e)).toBe(CA_PEM)
  })
  test('without the variable, the configured file is still read', () => {
    const e = { ...supabase, DATABASE_SSL_CA_FILE: ABSOLUTE_CA }
    expect(() => resolveCaCertificates(loadDatabaseConfig(e), e)).toThrow('cannot be read')
  })
  test('a Supabase host is satisfied by the variable alone, with no file configured', () => {
    const config = loadDatabaseConfig(supabase)
    expect(config.caFile).toBeUndefined()
    expect(() => assertConnectionSafety(config, { ...supabase, DATABASE_SSL_CA_B64: b64(CA_PEM) })).not.toThrow()
    expect(message(() => assertConnectionSafety(config, supabase))).toContain('DATABASE_SSL_CA_B64')
  })
  test('the driver pins an environment-provided bundle even though no file is configured', () => {
    const config = loadDatabaseConfig(supabase)
    expect(databaseOptions(config, CA_PEM).tls).toMatchObject({ rejectUnauthorized: true, serverName: 'aws-0-us-east-2.pooler.supabase.com', ca: CA_PEM })
  })
  test('the variable is refused when TLS is disabled, so it can never imply verification that is off', () => {
    const local = { NODE_ENV: 'development', DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/voxbazaar' }
    const config = loadDatabaseConfig(local)
    expect(config.tls).toBe('disable')
    expect(message(() => assertConnectionSafety(config, { ...local, DATABASE_SSL_CA_B64: b64(CA_PEM) }))).toContain('requires TLS')
    expect(resolveCaCertificates(config, { ...local, DATABASE_SSL_CA_B64: b64(CA_PEM) })).toBeUndefined()
  })
})
