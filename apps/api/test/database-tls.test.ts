// Offline only: all SQL clients below are fakes. Never loads a private env file or an API handler.
import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { rootCertificates } from 'node:tls'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { configureDatabase as configureRawDatabase, DatabaseConfigurationError } from '../src/lib/database-tls'
const configureDatabase: typeof configureRawDatabase = (e, readCa) => configureRawDatabase({ NODE_ENV: 'test', ...e }, readCa)
const fixturePassword = randomBytes(32).toString('hex')
const fixtureDatabaseUrl = (value: string) => { const url = new URL(value); url.password = fixturePassword; return url.toString() }
import { main, verifyDatabase, verificationErrorMessage } from '../scripts/verify-database'

const caPath = join(tmpdir(), 'synthetic-public-root.crt')
const remote = { NODE_ENV: 'test', DATABASE_URL: fixtureDatabaseUrl('postgres://vb_app:synthetic-unit-only@db.example.test:5432/postgres') }
const supabase = { NODE_ENV: 'test', DATABASE_URL: fixtureDatabaseUrl('postgres://vb_app.synthetic:synthetic-unit-only@aws-0-us-east-2.pooler.supabase.com:5432/postgres'), SUPABASE_CA_CERT_PATH: caPath }
const readCa = () => rootCertificates[0]!

describe('database configuration without database connections', () => {
  test('no Supabase settings preserve the existing local PostgreSQL fallback', () => {
    const config = configureDatabase({})
    expect(config.url).toBe('postgres://postgres:postgres@localhost:5432/voxbazaar')
    expect(config.options.tls).toBe(false)
  })
  test.each(['localhost', '127.0.0.1', '[::1]'])('explicit local %s remains compatible', host => {
    expect(configureDatabase({ DATABASE_URL: 'postgres://local:synthetic@' + host + ':55432/test' }).options.tls).toBe(false)
  })
  test('remote PostgreSQL never defaults to plaintext or unverified TLS', () => {
    expect(configureDatabase(remote).options.tls).toMatchObject({ rejectUnauthorized: true, serverName: 'db.example.test' })
  })
  test('Supabase uses the supplied CA and exact hostname with strict verification', () => {
    expect(configureDatabase(supabase, readCa).options.tls).toMatchObject({
      rejectUnauthorized: true, serverName: 'aws-0-us-east-2.pooler.supabase.com', ca: rootCertificates[0],
    })
  })
  test('local PostgreSQL can also opt into CA-backed TLS', () => {
    expect(configureDatabase({ DATABASE_URL: 'postgres://local:synthetic@[::1]/test', SUPABASE_CA_CERT_PATH: caPath }, readCa).options.tls)
      .toMatchObject({ rejectUnauthorized: true, serverName: '::1' })
  })
  test('a CA without DATABASE_URL cannot redirect a missing Supabase URL to local defaults', () => {
    expect(() => configureDatabase({ SUPABASE_CA_CERT_PATH: caPath }, readCa)).toThrow('DATABASE_URL')
  })
  test.each(['bad', 'mysql://user:synthetic@db.example.test/test', 'postgres://db.example.test/test',
    'postgres://user:synthetic@db.example.test/', 'postgres://user:synthetic@db.example.test/test#secret'])('invalid URL %s is rejected without values', url => {
    expect(() => configureDatabase({ DATABASE_URL: url })).toThrow('Invalid database configuration')
  })
  test.each(['disable', 'prefer', 'allow', 'require', 'verify-ca'])('remote weak TLS mode %s is refused', mode => {
    expect(() => configureDatabase({ ...remote, DATABASE_URL: remote.DATABASE_URL + '?sslmode=' + mode })).toThrow('TLS policy')
  })
  test.each(['?host=other.example.test', '?sslrootcert=other.pem', '?options=-c%20role=postgres',
    '?sslmode=verify-full&sslmode=disable'])('connection override %s is rejected', suffix => {
    expect(() => configureDatabase({ ...remote, DATABASE_URL: remote.DATABASE_URL + suffix })).toThrow('DATABASE_URL')
  })
  test('explicit verify-full is honored without leaving a URL override', () => {
    const config = configureDatabase({ ...remote, DATABASE_URL: remote.DATABASE_URL + '?sslmode=verify-full' })
    expect(config.options.tls).toMatchObject({ rejectUnauthorized: true })
    expect(config.url).not.toContain('?')
  })
  test('Supabase without a CA, transaction pooler and global TLS-disable intent are rejected', () => {
    expect(() => configureDatabase({ DATABASE_URL: supabase.DATABASE_URL })).toThrow('TLS policy')
    expect(() => configureDatabase({ ...supabase, DATABASE_URL: supabase.DATABASE_URL.replace(':5432', ':6543') }, readCa)).toThrow('TLS policy')
    expect(() => configureDatabase({ ...supabase, NODE_TLS_REJECT_UNAUTHORIZED: '0' }, readCa)).toThrow('TLS policy')
  })
  test.each(['ENOENT', 'EACCES', 'EIO'])('CA filesystem failure %s is sanitized', code => {
    let caught: any
    try { configureDatabase(supabase, () => { throw Object.assign(new Error('PRIVATE_PATH_AND_SECRET'), { code }) }) }
    catch (error) { caught = error }
    expect(caught.message).toContain('SUPABASE_CA_CERT_PATH')
    expect(caught.message).not.toContain('PRIVATE_PATH_AND_SECRET')
    expect(caught.message).not.toContain(caPath)
  })
  test.each(['not a certificate', '-----BEGIN CERTIFICATE-----broken-----END CERTIFICATE-----',
    '-----BEGIN PRIVATE KEY-----secret'])('invalid CA material is rejected without its contents', contents => {
    expect(() => configureDatabase(supabase, () => contents)).toThrow('SUPABASE_CA_CERT_PATH')
  })
  test('relative CA paths are refused before reading them', () => {
    let read = false
    expect(() => configureDatabase({ ...supabase, SUPABASE_CA_CERT_PATH: './relative.crt' }, () => { read = true; return readCa() })).toThrow()
    expect(read).toBe(false)
  })
  test.each([
    ['DATABASE_URL_MISSING', { SUPABASE_CA_CERT_PATH: caPath }],
    ['DATABASE_URL_INVALID', { DATABASE_URL: 'not-a-url-DO_NOT_PRINT' }],
    ['DATABASE_URL_INVALID', { DATABASE_URL: 'postgres://user:%zz@db.example.test/test' }],
    ['DATABASE_URL_USERNAME_MISSING', { DATABASE_URL: 'postgres://db.example.test?user=DO_NOT_PRINT&password=DO_NOT_PRINT' }],
    ['DATABASE_URL_CREDENTIALS_UNENCODED', { DATABASE_URL: 'postgresql://postgres.ref:DO_NOT?PRINT&x@aws-0-us-east-2.pooler.supabase.com:5432/postgres' }],
    ['DATABASE_URL_CREDENTIALS_UNENCODED', { DATABASE_URL: 'postgresql://postgres.ref:DO_NOT/PRINT@aws-0-us-east-2.pooler.supabase.com:5432/postgres' }],
    ['DATABASE_URL_CREDENTIALS_UNENCODED', { DATABASE_URL: 'postgresql://postgres.ref:DO_NOT#PRINT@aws-0-us-east-2.pooler.supabase.com:5432/postgres' }],
    ['DATABASE_URL_DATABASE_MISSING', { DATABASE_URL: 'postgres://user:DO_NOT_PRINT@db.example.test' }],
    ['DATABASE_URL_PARAMETERS_UNSUPPORTED', { DATABASE_URL: remote.DATABASE_URL + '?password=DO_NOT_PRINT' }],
    ['DATABASE_URL_PARAMETERS_UNSUPPORTED', { DATABASE_URL: remote.DATABASE_URL + '?sslmode=verify-full&sslmode=verify-full' }],
    ['CA_PATH_MISSING', { DATABASE_URL: supabase.DATABASE_URL }],
    ['CA_PATH_INVALID', { ...supabase, SUPABASE_CA_CERT_PATH: 'DO_NOT_PRINT.crt' }],
    ['TLS_CONFIGURATION_UNSUPPORTED', { ...remote, DATABASE_URL: remote.DATABASE_URL + '?sslmode=require' }],
  ] as const)('safe category %s never includes the configuration value', (reason, environment) => {
    let caught: unknown
    try { configureDatabase(environment, readCa) } catch (error) { caught = error }
    expect(caught).toBeInstanceOf(DatabaseConfigurationError)
    expect((caught as DatabaseConfigurationError).reason).toBe(reason)
    expect(verificationErrorMessage(caught)).toContain('[' + reason + ']')
    expect(verificationErrorMessage(caught)).not.toContain('DO_NOT_PRINT')
    expect(verificationErrorMessage(caught)).not.toContain('synthetic-unit-only')
  })
  test.each([
    ['ENOENT', 'CA_FILE_MISSING'], ['EACCES', 'CA_FILE_UNREADABLE'], ['EIO', 'CA_FILE_UNREADABLE'],
  ] as const)('filesystem %s reports only safe category %s', (code, reason) => {
    let caught: unknown
    try { configureDatabase(supabase, () => { throw Object.assign(new Error('DO_NOT_PRINT'), { code }) }) }
    catch (error) { caught = error }
    expect((caught as DatabaseConfigurationError).reason).toBe(reason)
    expect(verificationErrorMessage(caught)).not.toContain('DO_NOT_PRINT')
  })
  test('malformed CA material has its own safe category', () => {
    let caught: unknown
    try { configureDatabase(supabase, () => 'DO_NOT_PRINT') } catch (error) { caught = error }
    expect((caught as DatabaseConfigurationError).reason).toBe('CA_CERTIFICATE_INVALID')
    expect(verificationErrorMessage(caught)).not.toContain('DO_NOT_PRINT')
  })
})

describe('SELECT 1 verifier with injected SQL clients only', () => {
  test('--check-config validates offline and cannot open a SQL client', async () => {
    let opened = false
    const open = (): any => { opened = true; throw new Error('Must not connect') }
    await main(['--check-config'], remote, open)
    await expect(main(['--check-config'], {}, open)).rejects.toThrow('missing or empty')
    await expect(main(['--check-config', '--run'], remote, open)).rejects.toThrow('Use only')
    expect(opened).toBe(false)
  })
  test('Bun loads an external synthetic env file without importing a SQL client or querying a database', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vb-external-env-test-'))
    const cert = join(dir, 'ca.crt'), file = join(dir, 'database.env')
    writeFileSync(cert, rootCertificates[0]!)
    writeFileSync(file, 'DATABASE_URL=' + supabase.DATABASE_URL + '\nSUPABASE_CA_CERT_PATH="' + cert.replace(/\\/g, '/') + '"\n')
    const helper = fileURLToPath(new URL('../src/lib/database-tls.ts', import.meta.url))
    const code = 'import {configureDatabase} from ' + JSON.stringify(helper) + '; const c=configureDatabase(process.env);' +
      'if(!c.options.tls || c.options.tls.rejectUnauthorized!==true || !c.options.tls.ca) throw Error("TLS configuration missing");' +
      'console.log("External env loaded; no SQL client constructed");'
    const childEnvironment = { ...process.env }
    delete childEnvironment.DATABASE_URL; delete childEnvironment.SUPABASE_CA_CERT_PATH
    try {
      const child = Bun.spawn([process.execPath, '--no-env-file', '--env-file=' + file, '-e', code], {
        env: childEnvironment, stdout: 'pipe', stderr: 'pipe',
      })
      const [output, error, status] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
      expect(status).toBe(0); expect(error).toBe('')
      expect(output.trim()).toBe('External env loaded; no SQL client constructed')
    } finally { unlinkSync(file); unlinkSync(cert); rmdirSync(dir) }
  })
  test('no arguments cannot open a connection; unknown flags are refused', async () => {
    let opened = false
    const open = (): any => { opened = true; throw new Error('Should not open') }
    await main([], {}, open)
    await expect(main(['--force'], remote, open)).rejects.toThrow('Use only --run')
    expect(opened).toBe(false)
  })
  test('explicit execution still requires an explicit DATABASE_URL', async () => {
    let opened = false
    await expect(verifyDatabase({}, (): any => { opened = true })).rejects.toThrow('configuration')
    expect(opened).toBe(false)
  })
  test('CA-backed verifier performs exactly SELECT 1 then closes one bounded client', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vb-public-ca-test-')), file = join(dir, 'ca.crt')
    writeFileSync(file, rootCertificates[0]!) // Public built-in CA only; no keys or actual credentials.
    const events: string[] = []
    try {
      await verifyDatabase({ ...supabase, SUPABASE_CA_CERT_PATH: file }, (_url, options) => {
        expect(options).toMatchObject({ max: 1, connectionTimeout: 10, tls: { rejectUnauthorized: true, ca: rootCertificates[0] } })
        return { unsafe: async query => { events.push(query); return [{ '?column?': 1 }] },
          close: async options => { expect(options.timeout).toBe(5); events.push('close') } }
      })
      expect(events).toEqual(['SELECT 1', 'close'])
    } finally { unlinkSync(file); rmdirSync(dir) }
  })
  test.each(['ERR_TLS_CERT_ALTNAME_INVALID', 'SELF_SIGNED_CERT_IN_CHAIN', 'CERT_HAS_EXPIRED', 'ERR_POSTGRES_CONNECTION_TIMEOUT'])('driver failure %s closes once, does not retry, and never exposes secrets', async code => {
    let opened = 0, closed = 0, caught: any
    try {
      await verifyDatabase(remote, () => { opened++; return {
        unsafe: async () => { throw Object.assign(new Error('postgres://user:DO_NOT_PRINT@private.example.test/db'), { code }) },
        close: async () => { closed++ },
      } })
    } catch (error) { caught = error }
    expect(opened).toBe(1); expect(closed).toBe(1)
    expect(caught.message).not.toContain('DO_NOT_PRINT'); expect(caught.message).not.toContain('private.example.test')
    if (/TLS|CERT/.test(code)) expect(caught.message).toContain('TLS')
  })
  test('constructor, close and unexpected-result failures remain sanitized', async () => {
    await expect(verifyDatabase(remote, () => { throw new Error('SECRET constructor details') })).rejects.toThrow('Database connection verification failed')
    await expect(verifyDatabase(remote, () => ({ unsafe: async () => [{ x: 1 }], close: async () => { throw new Error('SECRET close details') } }))).rejects.toThrow('closing')
    let closed = false
    await expect(verifyDatabase(remote, () => ({ unsafe: async () => [], close: async () => { closed = true } }))).rejects.toThrow('verification failed')
    expect(closed).toBe(true)
  })
  test('even falsy thrown values fail closed', async () => {
    await expect(verifyDatabase(remote, () => { throw undefined })).rejects.toThrow('verification failed')
  })
  test('nested TLS errors produce only fixed public messages', () => {
    expect(verificationErrorMessage({ cause: { code: 'ERR_TLS_CERT_ALTNAME_INVALID', message: 'SECRET' } })).toContain('hostname mismatch')
    expect(verificationErrorMessage({ message: 'certificate failed SECRET' })).not.toContain('SECRET')
  })
  test('CLI formatting preserves the sanitized configuration and hostname failure category', async () => {
    for (const [e, open, expected] of [
      [{}, () => { throw new Error('Should not connect') }, 'configuration'],
      [remote, () => { throw { code: 'ERR_TLS_CERT_ALTNAME_INVALID', message: 'SECRET' } }, 'hostname mismatch'],
    ] as const) {
      let caught: unknown
      try { await main(['--run'], e, open) } catch (error) { caught = error }
      expect(verificationErrorMessage(caught)).toContain(expected)
      expect(verificationErrorMessage(caught)).not.toContain('SECRET')
    }
  })
})
