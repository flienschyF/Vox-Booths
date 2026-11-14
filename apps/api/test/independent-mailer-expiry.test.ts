import { test, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { assertMigrationPolicy } from '../db/migration-plan'

const root = resolve(import.meta.dir, '../../..')
const base = '0c2fc049abab53fd283b45e7e2e97760b5528639'
const dir = 'docs/database/proposals/auth/'
const sqlPath = dir + '0009_session_lineage_auth_hardening.sql.draft.txt'
const read = (p: string) => readFileSync(resolve(root, p), 'utf8')
const old = (p: string) => execFileSync('git', ['show', base + ':' + p], { cwd: root, encoding: 'utf8' })
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const sql = read(sqlPath)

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
  for (const p of protectedPaths) expect(read(p)).toBe(old(p))
})

test('SQL changes are confined to three worker bodies and proposal attribution', () => {
  const normalize = (s: string) => s.replace(/^--.*\n/gm, '').replace(/CREATE FUNCTION voxbazaar\.(claim_outbox|complete_outbox|fail_outbox)\([\s\S]*?\$fn\$;/g, '')
  expect(normalize(sql)).toBe(normalize(old(sqlPath)))
})

test('privilege receipts change source fingerprints only, not permission expectations', () => {
  const strip = (s: string) => s.replace(/src-md5=[a-f0-9]{32}/g, 'src-md5=BODY')
  for (const stage of ['0009', '0010', '0011']) {
    const p = dir + 'privileges/baseline-' + stage + '.txt'
    expect(strip(read(p))).toBe(strip(old(p)))
  }
})
