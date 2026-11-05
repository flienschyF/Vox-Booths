import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateRuntimeConfiguration, RuntimeConfigurationError } from '../src/lib/security-config'
import { configureDatabase, DatabaseConfigurationError } from '../src/lib/database-tls'

const strong = () => randomBytes(32).toString('base64url')
function databaseUrl(host = 'db.example.test', username = 'voxbazaar_app', password = strong()) {
  const url = new URL('postgresql://' + host + '/voxbazaar_test')
  url.username = username; url.password = password
  return url.toString()
}
const template = readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
const documentedJwt = template.match(/^JWT_SECRET=(.*)$/m)?.[1]?.trim()

describe('fail-closed runtime JWT configuration (no clients or private files)', () => {
  for (const mode of ['production', 'staging', 'preview', 'unset', undefined, '', 'unexpected-mode']) {
    test('missing signing material is rejected in nonlocal mode ' + (mode || '(missing)'), () => {
      expect(() => validateRuntimeConfiguration({ NODE_ENV: mode })).toThrow(RuntimeConfigurationError)
    })
  }
  test('the documented JWT example cannot start a production API', () => {
    expect(documentedJwt).toBeDefined()
    expect(() => validateRuntimeConfiguration({ NODE_ENV: 'production', JWT_SECRET: documentedJwt })).toThrow(RuntimeConfigurationError)
  })
  for (const [label, value] of [
    ['short', 'short'], ['repeated', 'x'.repeat(64)], ['periodic', 'abCD12ef'.repeat(8)],
    ['sequence', 'abcdefghijklmnopqrstuvwxyz0123456789'],
    ['placeholder', 'change-me-before-running-outside-local-mode'],
    ['test-only', 'synthetic-test-secret-never-a-live-credential'],
    ['default-phrase', 'a-long-default-signing-configuration-value'],
    ['dictionary-phrase', 'a-very-long-super-secret-signing-phrase'],
  ]) {
    test('obviously weak signing material is rejected: ' + label, () => {
      expect(() => validateRuntimeConfiguration({ NODE_ENV: 'production', JWT_SECRET: value })).toThrow(RuntimeConfigurationError)
    })
  }
  test.each(['production', 'preview', 'staging'])('independent signing material is accepted in %s', NODE_ENV => {
    expect(validateRuntimeConfiguration({ NODE_ENV, JWT_SECRET: strong() }).local).toBe(false)
  })
  test.each(['development', 'test'])('explicit %s retains local configuration compatibility', NODE_ENV => {
    const result = validateRuntimeConfiguration({ NODE_ENV })
    expect(result.local).toBe(true); expect(result.jwtSecret).toBeUndefined()
  })
  test('errors contain only a setting/category, not the supplied value', () => {
    const value = 'PRIVATE_MARKER_' + 'x'.repeat(4)
    let caught: any
    try { validateRuntimeConfiguration({ NODE_ENV: 'production', JWT_SECRET: value }) } catch (error) { caught = error }
    expect(caught.setting).toBe('JWT_SECRET'); expect(caught.message.includes(value)).toBe(false)
  })
  test.each(['missing', 'documented', 'repeated'])('runtime env import refuses %s signing material before certificate access', kind => {
    const e: Record<string, string> = {}
    for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE']) if (process.env[key]) e[key] = process.env[key]!
    Object.assign(e, { NODE_ENV: 'production', DATABASE_URL: databaseUrl(), SUPABASE_CA_CERT_PATH: join(import.meta.dir, 'must-not-read-ca') })
    if (kind === 'documented') e.JWT_SECRET = documentedJwt!
    if (kind === 'repeated') e.JWT_SECRET = 'x'.repeat(64)
    const entry = new URL('../src/lib/env.ts', import.meta.url).href
    const source = 'try { await import(' + JSON.stringify(entry) + '); process.exitCode=2 } catch(e) { console.log(e.name + ":" + e.reason) }'
    const child = Bun.spawnSync([process.execPath, '--no-env-file', '--eval', source], { env: e, stdout: 'pipe', stderr: 'pipe' })
    expect(child.exitCode).toBe(0)
    expect(child.stdout.toString().trim()).toBe('RuntimeConfigurationError:' + (kind === 'missing' ? 'MISSING' : 'WEAK'))
    expect(child.stderr.toString().trim()).toBe('')
  })
})

describe('nonlocal database authentication and TLS policy (no connections)', () => {
  test.each(['production', 'preview', undefined])('mode %s cannot use an implicit local database', NODE_ENV => {
    expect(() => configureDatabase({ NODE_ENV })).toThrow(DatabaseConfigurationError)
  })
  test.each(['development', 'test'])('explicit %s keeps the legacy loopback development fallback', NODE_ENV => {
    expect(configureDatabase({ NODE_ENV }).options.tls).toBe(false)
  })
  for (const [label, password] of [['empty', ''], ['short', 'short'], ['default', 'postgres'], ['repeated', 'x'.repeat(64)]]) {
    test('nonlocal database authentication rejects ' + label, () => {
      expect(() => configureDatabase({ NODE_ENV: 'production', DATABASE_URL: databaseUrl(undefined, undefined, password) })).toThrow(DatabaseConfigurationError)
    })
  }
  test.each(['postgres', 'postgres.project', 'root', 'admin'])('production refuses administrator role %s', username => {
    expect(() => configureDatabase({ NODE_ENV: 'production', DATABASE_URL: databaseUrl(undefined, username) })).toThrow(DatabaseConfigurationError)
  })
  test('valid production authentication retains certificate and hostname verification', () => {
    expect(configureDatabase({ NODE_ENV: 'production', DATABASE_URL: databaseUrl() }).options.tls).toMatchObject({ rejectUnauthorized: true })
  })
  test('production loopback is not an implicit TLS bypass', () => {
    const e = { NODE_ENV: 'production', DATABASE_URL: databaseUrl('127.0.0.1') }
    expect(configureDatabase(e).options.tls).toMatchObject({ rejectUnauthorized: true })
    expect(() => configureDatabase({ ...e, DATABASE_URL: e.DATABASE_URL + '?sslmode=disable' })).toThrow(DatabaseConfigurationError)
  })
  test('explicit development cannot send a published database default to a remote host', () => {
    expect(() => configureDatabase({ NODE_ENV: 'development', DATABASE_URL: databaseUrl(undefined, 'app', 'postgres') })).toThrow(DatabaseConfigurationError)
  })
  test('bad authentication is rejected before the CA callback can read a file', () => {
    let read = false
    expect(() => configureDatabase({ NODE_ENV: 'production', DATABASE_URL: databaseUrl(undefined, 'app', 'short'), SUPABASE_CA_CERT_PATH: '/never-read.crt' }, () => { read = true; return '' })).toThrow(DatabaseConfigurationError)
    expect(read).toBe(false)
  })
  test('bad authentication does not echo a connection value', () => {
    const url = databaseUrl(undefined, 'app', 'DO_NOT_PRINT')
    let caught: any
    try { configureDatabase({ NODE_ENV: 'production', DATABASE_URL: url }) } catch (error) { caught = error }
    expect(caught.publicMessage.includes('DO_NOT_PRINT')).toBe(false)
    expect(caught.publicMessage.includes(url)).toBe(false)
  })
})
