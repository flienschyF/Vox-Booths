import { test, expect } from 'bun:test'
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { verifyBaseline } from '../../../scripts/security/verify-mailer-baseline.mjs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { assertMigrationPolicy } from '../db/migration-plan'

const root = resolve(import.meta.dir, '../../..')
const base = '0c2fc049abab53fd283b45e7e2e97760b5528639'
const dir = 'docs/database/proposals/auth/'
const sqlPath = dir + '0009_session_lineage_auth_hardening.sql.draft.txt'
const read = (p: string) => readFileSync(resolve(root, p), 'utf8')
verifyBaseline(root)
const old = (p: string) => execFileSync('git', ['show', base + ':' + p], { cwd: root, encoding: 'utf8' })
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const sql = read(sqlPath)
const manifestBytes = readFileSync(resolve(root, 'docs/database/proposals/packaging-manifest.json'))
const manifestHash = 'edc7d0928780519024825864c57667fa6e78fedef2faaded97010512c80ad1b1'
function mapping(bytes: Buffer) {
  expect(hash(bytes)).toBe(manifestHash)
  const files = JSON.parse(bytes.toString()).Files as {materializedPath: string, packagedPath: string}[]
  expect(files.length).toBe(179)
  const paths = new Map(files.map(f => [f.materializedPath, f.packagedPath]))
  expect(paths.size).toBe(179)
  expect(new Set(paths.values()).size).toBe(179)
  return paths
}
const packaged = mapping(manifestBytes)
const currentPath = (p: string) => packaged.get(p) ?? p
const baselinePath = (p: string) => [...packaged].find(([, to]) => to === p)?.[0] ?? p
const equalBytes = (a: string, b: string) => expect(a).toBe(b)
const stripPrivileges = (s: string) => s.replace(/src-md5=[a-f0-9]{32}/g, 'src-md5=BODY')

test('candidate hashes and maintained SQL policy are enforced', () => {
  const pins = JSON.parse(read(dir + 'executor/candidates.json'))
  for (const p of pins) {
    const bytes = readFileSync(resolve(root, dir, 'executor', p.draft))
    expect(hash(bytes)).toBe(p.sha256)
    expect(() => assertMigrationPolicy(p.name, bytes.toString())).not.toThrow()
  }
})

test('only 0009 changes; reverse drafts and maintained manifests stay frozen', () => {
  const paths = execFileSync('git', ['ls-tree', '-r', '--name-only', base], { cwd: root, encoding: 'utf8' }).trim().split('\n')
  const protectedPaths = paths.filter(p => /(?:\.sql\.draft\.txt|\.reverse\.|manifest\.json$)/.test(p) && p !== sqlPath)
  expect(protectedPaths.length).toBeGreaterThan(7)
  for (const p of protectedPaths) equalBytes(read(currentPath(p)), old(p))
})

test('SQL changes are confined to three worker bodies and proposal attribution', () => {
  const normalize = (s: string) => s.replace(/^--.*\n/gm, '').replace(/CREATE FUNCTION voxbazaar\.(claim_outbox|complete_outbox|fail_outbox)\([\s\S]*?\$fn\$;/g, '')
  expect(normalize(sql)).toBe(normalize(old(baselinePath(sqlPath))))
})

test('privilege receipts change source fingerprints only, not permission expectations', () => {
  const strip = stripPrivileges
  for (const stage of ['0009', '0010', '0011']) {
    const p = dir + 'privileges/baseline-' + stage + '.txt'
    expect(strip(read(p))).toBe(strip(old(p)))
  }
})

test('missing baseline object fails closed without fetching from tests', () => {
  const empty = mkdtempSync(resolve(tmpdir(), 'vb-baseline-negative-'))
  execFileSync('git', ['init', '--quiet', empty])
  expect(() => verifyBaseline(empty)).toThrow('PINNED_BASELINE_UNAVAILABLE')
})
test('altered protected bytes remain rejected', () => {
  const p = dir + '0010_revoke_direct_auth_writes.sql.draft.txt'
  expect(() => equalBytes(read(currentPath(p)) + '\n-- unauthorized change', old(p))).toThrow()
})
test('incorrect rename mapping is rejected', () => {
  const wrong = JSON.parse(manifestBytes.toString())
  wrong.Files[0].packagedPath = wrong.Files[1].packagedPath
  expect(() => mapping(Buffer.from(JSON.stringify(wrong)))).toThrow()
})
test('changed privilege expectations remain rejected after fingerprint normalization', () => {
  const p = dir + 'privileges/baseline-0009.txt'
  expect(() => equalBytes(stripPrivileges(read(p) + '\nUNAPPROVED GRANT'), stripPrivileges(old(p)))).toThrow()
})

test('packaged probe resolves to the unchanged pre-packaging baseline bytes', () => {
  const original = 'docs/database/proposals/aud-01/phase2/probes.sql'
  expect(currentPath(original)).toBe(original + '.draft.txt')
  expect(baselinePath(currentPath(original))).toBe(original)
  equalBytes(read(currentPath(original)), old(original))
})
