// Source-only positive/negative controls. No SQL execution, network or database.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import cp from 'node:child_process'
import assert from 'node:assert/strict'
const packet=fs.mkdtempSync(path.join(os.tmpdir(),'vb-sql-guard-controls-'))
const guardPath='scripts/security/check-sql-proposals.mjs'
const guard=fs.readFileSync(new URL('./check-sql-proposals.mjs',import.meta.url))
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const write=(root,p,bytes)=>{const f=path.join(root,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes)}
const invoke=(root,log)=>{const r=cp.spawnSync(process.execPath,[guardPath],{cwd:root,encoding:'utf8',windowsHide:true,timeout:10000});fs.writeFileSync(path.join(packet,log),r.stdout+r.stderr);return{exit:r.status,signal:r.signal,error:r.error?.code,diagnostic:(r.stdout+r.stderr).split(/\r?\n/).find(l=>l.startsWith('Error:'))||r.stdout.trim()}}
let n = 0
const controls = []
function fixture() {
  const root = path.join(packet, 'fixtures', String(++n).padStart(2, '0'))
  write(root, guardPath, guard)
  const sql = '-- Documentation archive only. Never executed.\nDROP TABLE secret;\n'
  const archive = 'docs/database/proposals/example.sql.proposal.txt'
  write(root, archive, sql)
  write(root, 'docs/database/proposals/archive-manifest.json', JSON.stringify({ SchemaVersion: 1, Archives: [{ archivePath: archive, sha256: hash(sql) }] }))
  write(root, 'package.json', JSON.stringify({ scripts: { test: 'echo offline' } }))
  return root
}
function check(id, mutate, expected) {
  const root = fixture()
  try {
    mutate(root)
    const r = invoke(root, 'control-' + String(n).padStart(2, '0') + '.log')
    assert.equal(r.error, undefined)
    assert.equal(r.signal, null)
    if (expected === 'PASS') {
      assert.equal(r.exit, 0, r.diagnostic)
      assert.match(r.diagnostic, /SQL proposal guard passed/)
    } else {
      assert.equal(r.exit, 1, r.diagnostic)
      assert(r.diagnostic.includes(expected), r.diagnostic)
    }
    controls.push({ id, status: 'PASS', expected: expected === 'PASS' ? 'allow documentation only' : 'reject', actualExit: r.exit, diagnostic: r.diagnostic })
  } catch (e) {
    controls.push({ id, status: 'FAIL', error: e.message })
  }
}

check('P01-pinned-documentation-archive', () => {}, 'PASS')
check('P02-inert-draft-txt-and-package-description', r => {
  write(r, 'docs/database/proposals/auth/0009.sql.draft.txt', '-- inert, not an execution entrypoint\nSELECT 1;\n')
  write(r, 'package.json', JSON.stringify({ description: 'docs/database/proposals is documentation', scripts: { test: 'echo offline' } }))
}, 'PASS')
for (const extension of ['sql', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'ps1', 'sh', 'bat', 'cmd', 'py', 'SQL']) {
  check('N-extension-' + extension, r => write(r, 'docs/database/proposals/nested/probe.' + extension, '-- never executed\n'), 'Executable drafts found')
}
check('N-malicious-SQL-file', r => write(r, 'docs/database/proposals/unsafe.sql', 'DROP TABLE users; GRANT vb_owner TO vb_app;'), 'Executable drafts found')
check('N-benign-SQL-file-still-forbidden', r => write(r, 'docs/database/proposals/benign.sql', 'SELECT 1;'), 'Executable drafts found')
check('N-archive-tamper', r => write(r, 'docs/database/proposals/example.sql.proposal.txt', '-- changed archive'), 'Proposal archive changed')
check('N-archive-path-escape', r => write(r, 'docs/database/proposals/archive-manifest.json', JSON.stringify({ Archives: [{ archivePath: 'docs/database/outside.sql.proposal.txt', sha256: '0'.repeat(64) }] })), 'Invalid proposal archive path')
check('N-archive-wrong-suffix', r => write(r, 'docs/database/proposals/archive-manifest.json', JSON.stringify({ Archives: [{ archivePath: 'docs/database/proposals/example.txt', sha256: '0'.repeat(64) }] })), 'Invalid proposal archive path')
check('N-package-execution-reference', r => write(r, 'package.json', JSON.stringify({ scripts: { test: 'bun docs/database/proposals/probe.sql.draft.txt' } })), 'A proposal is referenced by an execution entry point')
check('N-package-backslash-reference', r => write(r, 'apps/api/package.json', JSON.stringify({ scripts: { test: 'bun docs\\database\\proposals\\probe.txt' } })), 'A proposal is referenced by an execution entry point')
check('N-workflow-reference', r => write(r, '.github/workflows/probe.yml', 'steps:\n - run: psql -f docs/database/proposals/probe.txt\n'), 'A proposal is referenced by an execution entry point')
check('N-runtime-migrator-archive-reference', r => write(r, 'apps/api/db/migrate.ts', '// forbidden.sql.proposal.txt\n'), 'A proposal is referenced by an execution entry point')
check('N-proposal-directory-junction', r => {
  const target = path.join(r, 'owned-target'); fs.mkdirSync(target)
  fs.symlinkSync(target, path.join(r, 'docs/database/proposals/linked'), 'junction')
}, 'Proposal/workflow symlinks require review')
check('N-workflow-directory-junction', r => {
  const target = path.join(r, 'owned-target'); fs.mkdirSync(target)
  fs.mkdirSync(path.join(r, '.github/workflows'), { recursive: true })
  fs.symlinkSync(target, path.join(r, '.github/workflows/linked'), 'junction')
}, 'Proposal/workflow symlinks require review')

const result = { guardSHA256: hash(guard), counts: { PASS: controls.filter(x => x.status === 'PASS').length, FAIL: controls.filter(x => x.status === 'FAIL').length, SKIP: 0, BLOCKED: 0 }, controls }
fs.writeFileSync(path.join(packet, 'GUARD_CONTROLS.json'), JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify({ ...result.counts, evidence: packet }))
if (result.counts.FAIL) process.exitCode = 1
