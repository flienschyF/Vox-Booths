// Offline: fake values only. Never touches apps/api/.env.supabase.
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildDatabaseUrl, buildValues, encodePassword, renderEnv, SetupCheckError } from '../scripts/supabase-env'
import { loadDatabaseConfig } from '../src/lib/database-config'

const dir = mkdtempSync(join(tmpdir(), 'vb setup '))
const ca = join(dir, 'fake-ca.pem')
writeFileSync(ca, '-----BEGIN CERTIFICATE-----\nZmFrZQ==\n-----END CERTIFICATE-----\n')
const base = { projectRef: 'abcdefghijklmnopqrst', poolerHost: 'aws-0-us-east-1.pooler.supabase.com', password: 'Xq7#Lm@9/zR:t?%$Kw2v', caFile: ca }
const check = (fn: () => unknown) => { try { fn() } catch (e) { return e instanceof SetupCheckError ? e.check : 'other' } return 'none' }

describe('setup:supabase URL building', () => {
  test('percent-encodes every reserved character', () => {
    const enc = encodePassword(base.password)
    expect(enc).not.toMatch(/[#@/:?$]/)
    expect(decodeURIComponent(enc)).toBe(base.password)
  })
  test('builds vb_app.<ref> on 5432 with no query parameters', () => {
    const url = new URL(buildDatabaseUrl(base))
    expect(decodeURIComponent(url.username)).toBe('vb_app.' + base.projectRef)
    expect(decodeURIComponent(url.password)).toBe(base.password)
    expect(url.port).toBe('5432'); expect(url.search).toBe(''); expect(url.pathname).toBe('/postgres')
  })
  test('the built URL passes the API loader as a session/voxbazaar/verify-full runtime config', () => {
    const c = loadDatabaseConfig({ NODE_ENV: 'development', DATABASE_URL: buildDatabaseUrl(base), DATABASE_CONNECTION_MODE: 'session', DATABASE_SCHEMA: 'voxbazaar', DATABASE_SSL_CA_FILE: ca })
    expect([c.mode, c.schema, c.tls, c.purpose]).toEqual(['session', 'voxbazaar', 'verify-full', 'runtime'])
  })
  test('rejects bad inputs by check name only', () => {
    expect(check(() => buildDatabaseUrl({ ...base, projectRef: 'BAD REF' }))).toBe('project-ref')
    expect(check(() => buildDatabaseUrl({ ...base, poolerHost: 'db.example.com' }))).toBe('pooler-host')
    expect(check(() => buildDatabaseUrl({ ...base, poolerHost: 'host.pooler.supabase.com:6543' }))).toBe('pooler-host')
    expect(check(() => buildValues({ ...base, password: 'short' }))).toBe('connection-safety')
    expect(check(() => buildValues({ ...base, caFile: 'relative/ca.pem' }))).toBe('ca-file-path')
    expect(check(() => buildValues({ ...base, caFile: join(dir, 'missing.pem') }))).toBe('ca-file-exists')
  })
  test('error messages never contain the password', () => {
    try { buildValues({ ...base, caFile: join(dir, 'missing.pem') }) } catch (e) { expect(String((e as Error).message)).not.toContain('Xq7') }
  })
})

describe('setup:supabase rendered file', () => {
  const template = readFileSync(join(import.meta.dir, '..', '.env.supabase.example'), 'utf8')
  test('keeps the template structure and replaces only the three values', () => {
    const out = renderEnv(template, buildValues(base, 'j'.repeat(64)))
    const keys = (t: string) => t.split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=/.exec(l)?.[1]).filter(Boolean)
    expect(keys(out)).toEqual(keys(template))
    expect(out.split('\n').filter((l, i) => l !== template.split(/\r?\n/)[i]).map((l) => l.split('=')[0])).toEqual(['DATABASE_URL', 'DATABASE_SSL_CA_FILE', 'JWT_SECRET'])
  })
  test('Bun loads the written values literally (spaces in paths, $ and % in the URL)', async () => {
    const file = join(dir, 'fake.env')
    writeFileSync(file, renderEnv(template, buildValues(base, 'j'.repeat(64))))
    const p = Bun.spawnSync([process.execPath, '--env-file=' + file, '-e', 'console.log(JSON.stringify([process.env.DATABASE_URL, process.env.DATABASE_SSL_CA_FILE, process.env.JWT_SECRET]))'], { cwd: dir, env: { PATH: process.env.PATH ?? '' } })
    expect(JSON.parse(p.stdout.toString())).toEqual([buildDatabaseUrl(base), ca, 'j'.repeat(64)])
  })
  test('generates a random JWT secret of 64 characters', () => {
    const a = buildValues(base).JWT_SECRET, b = buildValues(base).JWT_SECRET
    expect(a).toHaveLength(64); expect(a).not.toBe(b)
  })
})
