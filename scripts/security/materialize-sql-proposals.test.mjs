import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import cp from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { safePath, validateEntries, validateManifest, verifyMaterialization, sha256 } from './materialize-sql-proposals.mjs'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const original = 'docs/database/proposals/test.sql'
const input = { packagedPath: original + '.draft.txt', materializedPath: original, sha256: 'a'.repeat(64), originalMode: '100644' }
const entry = p => ({ path: p, mode: '100644', oid: 'a'.repeat(40) })
const manifest = () => ({ SchemaVersion: 1, InputCount: 1, Files: [{ ...input }] })
const entries = () => [entry(input.packagedPath)]
test('regular paths and inert mapping are supported', () => {
  assert.equal(safePath('docs/database/proposals/a.sql.draft.txt'), 'docs/database/proposals/a.sql.draft.txt')
  validateEntries(entries()); validateManifest(manifest(), entries())
})
for (const p of ['../outside', '/absolute', 'C:/outside', 'a\\b', 'a/../b', 'a//b', '.git/config', 'node_modules/a', 'CON.txt', 'a:stream', 'a.', 'a ', '.env', '.env.local', 'a\0b']) {
  test('reject unsafe/private path ' + JSON.stringify(p), () => assert.throws(() => safePath(p)))
}
for (const mode of ['120000', '160000']) test('reject non-regular tree mode ' + mode, () => assert.throws(() => validateEntries([{ ...entry('a'), mode }]), /NON_REGULAR_GIT_ENTRY/))
test('reject case collisions', () => assert.throws(() => validateEntries([entry('A'), entry('a')]), /CASE_COLLISION/))
for (const p of ['snapshot.tar', 'SQL_PROPOSAL_MATERIALIZATION.json']) test('reject reserved output ' + p, () => assert.throws(() => validateEntries([entry(p)]), /RESERVED_MATERIALIZATION_PATH/))
for (const [label, mutate] of [
  ['schema version', m => m.SchemaVersion = 2],
  ['wrong count', m => m.InputCount = 2],
  ['path escape', m => m.Files[0].materializedPath = '../outside.sql'],
  ['non-proposal path', m => { m.Files[0].materializedPath = 'apps/api/db/a.sql'; m.Files[0].packagedPath = 'apps/api/db/a.sql.draft.txt' }],
  ['bad hash', m => m.Files[0].sha256 = 'bad'],
  ['bad original mode', m => m.Files[0].originalMode = '120000'],
  ['wrong suffix', m => m.Files[0].packagedPath = original + '.txt'],
  ['duplicate mapping', m => { m.Files.push({ ...m.Files[0] }); m.InputCount++ }],
]) test('reject manifest ' + label, () => { const m = manifest(); mutate(m); assert.throws(() => validateManifest(m, entries())) })
test('reject native destination collision', () => assert.throws(() => validateManifest(manifest(), [...entries(), entry(original)]), /MISSING_OR_COLLIDING_ARTIFACT/))
test('reject an unmanifested active proposal', () => assert.throws(() => validateManifest(manifest(), [...entries(), entry('docs/database/proposals/other.sh')]), /ACTIVE_PROPOSAL_IN_SOURCE/))
test('packaged input cannot retain execution mode', () => assert.throws(() => validateManifest(manifest(), [{ ...entry(input.packagedPath), mode: '100755' }]), /PACKAGED_INPUT_MUST_BE_NONEXECUTABLE/))
test('reject missing packaged payload', () => assert.throws(() => validateManifest(manifest(), []), /MISSING_OR_COLLIDING_ARTIFACT/))
test('source repository cannot masquerade as disposable materialization', () => assert.throws(() => verifyMaterialization(root), /NOT_DISPOSABLE_MATERIALIZATION/))
test('nested temp directory is not an allowed materialization root', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-materializer-negative-'))
  const nested = path.join(parent, 'vb-sql-proposals-materialized-forbidden'); fs.mkdirSync(nested)
  assert.throws(() => verifyMaterialization(nested), /NOT_DISPOSABLE_MATERIALIZATION/)
})
test('a directory junction cannot masquerade as a materialization root', () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-sql-proposals-materialized-negative-'))
  const link = target + '-junction'; fs.symlinkSync(target, link, 'junction')
  assert.throws(() => verifyMaterialization(link), /NOT_DISPOSABLE_MATERIALIZATION/)
})
for (const args of [[], ['--prepare-local'], ['--prepare-local', '--tree', '0'.repeat(40), '--output', root]]) {
  test('CLI refuses missing approval or caller-chosen destination ' + args.join(' '), () => {
    const r = cp.spawnSync(process.execPath, ['scripts/security/materialize-sql-proposals.mjs', ...args], { cwd: root, encoding: 'utf8', windowsHide: true })
    assert.equal(r.status, 2); assert.match(r.stderr, /REFUSED USAGE/)
  })
}
test('all 179 payloads match the frozen independent candidate; no semantic edits', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'docs/database/proposals/packaging-manifest.json')))
  assert.equal(m.Files.length, 179)
  for (const f of m.Files) {
    const old = cp.execFileSync('git', ['show', m.SourceCandidateTree + ':' + f.materializedPath], { cwd: root })
    const bytes = fs.readFileSync(path.join(root, f.packagedPath))
    assert(bytes.equals(old), f.packagedPath); assert.equal(sha256(bytes), f.sha256)
    assert(!fs.existsSync(path.join(root, f.materializedPath)))
  }
})
