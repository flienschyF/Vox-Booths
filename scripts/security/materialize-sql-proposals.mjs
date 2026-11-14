// Offline preparation only. Never runs SQL, proposal scripts, package installation or a database.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import cp from 'node:child_process'
import { fileURLToPath } from 'node:url'

const manifestPath = 'docs/database/proposals/packaging-manifest.json'
const receiptName = 'SQL_PROPOSAL_MATERIALIZATION.json'
const prefix = 'vb-sql-proposals-materialized-'
const executable = /\.(?:sql|ts|tsx|js|jsx|mjs|cjs|ps1|sh|bat|cmd|py)$/i
export const sha256 = b => crypto.createHash('sha256').update(b).digest('hex')
const blob = b => crypto.createHash('sha1').update('blob ' + b.length + '\0').update(b).digest('hex')

export function safePath(p) {
  if (typeof p !== 'string' || !p || /[\\:\x00-\x1f\x7f]/.test(p) || p.startsWith('/')) throw Error('UNSAFE_PATH')
  for (const part of p.split('/')) {
    if (!part || part === '.' || part === '..' || /[. ]$/.test(part) || /^(?:\.git|node_modules)$/i.test(part) || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)) throw Error('UNSAFE_PATH')
    if (/^\.env(?:\.|$)/i.test(part) && !/^\.env(?:\.[a-z0-9_-]+)*\.example$/i.test(part)) throw Error('PRIVATE_ENV_REFUSED')
  }
  return p
}
export function validateEntries(entries) {
  const seen = new Set()
  for (const e of entries) {
    safePath(e.path)
    if ([receiptName, 'snapshot.tar'].includes(e.path)) throw Error('RESERVED_MATERIALIZATION_PATH')
    if (!['100644', '100755'].includes(e.mode) || !/^[a-f0-9]{40}$/.test(e.oid)) throw Error('NON_REGULAR_GIT_ENTRY')
    const key = e.path.toLowerCase()
    if (seen.has(key)) throw Error('CASE_COLLISION')
    seen.add(key)
  }
}
export function validateManifest(m, entries) {
  if (m.SchemaVersion !== 1 || !Array.isArray(m.Files) || !m.Files.length || m.InputCount !== m.Files.length) throw Error('INVALID_PACKAGING_MANIFEST')
  const files = new Set(entries.map(e => e.path)), used = new Set()
  for (const f of m.Files) {
    safePath(f.packagedPath); safePath(f.materializedPath)
    if (!f.materializedPath.startsWith('docs/database/proposals/') || !executable.test(f.materializedPath) || f.packagedPath !== f.materializedPath + '.draft.txt') throw Error('INVALID_PACKAGING_PATH')
    if (!/^[a-f0-9]{64}$/.test(f.sha256)) throw Error('INVALID_PACKAGING_HASH')
    if (!['100644', '100755'].includes(f.originalMode)) throw Error('INVALID_ORIGINAL_MODE')
    if (used.has(f.materializedPath.toLowerCase())) throw Error('DUPLICATE_PACKAGING_PATH')
    used.add(f.materializedPath.toLowerCase())
    if (!files.has(f.packagedPath) || entries.some(e => e.path.toLowerCase() === f.materializedPath.toLowerCase())) throw Error('MISSING_OR_COLLIDING_ARTIFACT')
    if (entries.find(e => e.path === f.packagedPath).mode !== '100644') throw Error('PACKAGED_INPUT_MUST_BE_NONEXECUTABLE')
  }
  if (entries.some(e => e.path.startsWith('docs/database/proposals/') && executable.test(e.path))) throw Error('ACTIVE_PROPOSAL_IN_SOURCE')
}
function localRoot(p) {
  const root = fs.realpathSync(p), parent = fs.realpathSync(os.tmpdir())
  // Bun on Windows can retain an 8.3 temp alias while expanding the root's long name.
  // Compare actual directory identities, never allow a different parent by string exception.
  const actual = fs.statSync(path.dirname(root), { bigint: true }), expected = fs.statSync(parent, { bigint: true })
  if (!actual.isDirectory() || actual.ino === 0n || expected.ino === 0n || actual.dev !== expected.dev || actual.ino !== expected.ino || !path.basename(root).startsWith(prefix) || fs.lstatSync(p).isSymbolicLink()) throw Error('NOT_DISPOSABLE_MATERIALIZATION')
  return root
}
function regular(root, relative) {
  safePath(relative)
  let current = root
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    const s = fs.lstatSync(current)
    if (s.isSymbolicLink()) throw Error('MATERIALIZED_LINK_REFUSED')
  }
  if (!fs.lstatSync(current).isFile()) throw Error('NON_REGULAR_MATERIALIZED_FILE')
  return fs.readFileSync(current)
}
export function verifyMaterialization(p) {
  const root = localRoot(p), r = JSON.parse(regular(root, receiptName))
  if (r.SchemaVersion !== 1 || r.Purpose !== 'EXPLICIT_DISPOSABLE_LOCAL_REVIEW_ONLY' || !/^[a-f0-9]{40}$/.test(r.SourceTree) || !/^[a-f0-9]{64}$/.test(r.Nonce)) throw Error('INVALID_MATERIALIZATION_RECEIPT')
  validateEntries(r.Entries)
  for (const e of r.Entries) if (blob(regular(root, e.path)) !== e.oid) throw Error('MATERIALIZED_SOURCE_CHANGED')
  const m = JSON.parse(regular(root, manifestPath)); validateManifest(m, r.Entries)
  for (const f of m.Files) {
    if (sha256(regular(root, f.packagedPath)) !== f.sha256 || sha256(regular(root, f.materializedPath)) !== f.sha256) throw Error('MATERIALIZED_PAYLOAD_CHANGED')
  }
  const allowed = new Set([...r.Entries.map(e => e.path), ...m.Files.map(f => f.materializedPath), receiptName, 'snapshot.tar'])
  const walk = (directory, relative = '') => {
    for (const e of fs.readdirSync(directory, { withFileTypes: true })) {
      const p = relative ? relative + '/' + e.name : e.name
      if (e.isSymbolicLink()) throw Error('MATERIALIZED_LINK_REFUSED')
      if (e.isDirectory()) walk(path.join(directory, e.name), p)
      else if (!e.isFile() || !allowed.has(p)) throw Error('UNREVIEWED_MATERIALIZED_FILE')
    }
  }
  walk(root)
  return { root, tree: r.SourceTree, count: m.Files.length }
}
export function materialize(root, tree) {
  if (!/^[a-f0-9]{40}$/.test(tree)) throw Error('EXACT_GIT_TREE_REQUIRED')
  root = fs.realpathSync(root)
  const env = Object.fromEntries(['SystemRoot', 'WINDIR', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'COMSPEC', 'USERPROFILE', 'HOME'].filter(k => process.env[k]).map(k => [k, process.env[k]]))
  const git = args => cp.execFileSync('git', args, { cwd: root, env, maxBuffer: 128 * 1024 * 1024, windowsHide: true })
  if (git(['cat-file', '-t', tree]).toString().trim() !== 'tree') throw Error('GIT_TREE_OBJECT_REQUIRED')
  const entries = git(['ls-tree', '-rz', '--full-tree', tree]).toString('utf8').split('\0').filter(Boolean).map(line => {
    const match = /^(\d+) blob ([a-f0-9]{40})\t([\s\S]+)$/.exec(line)
    if (!match) throw Error('NON_BLOB_TREE_ENTRY')
    return { mode: match[1], oid: match[2], path: match[3] }
  })
  validateEntries(entries)
  const manifest = JSON.parse(git(['show', tree + ':' + manifestPath])); validateManifest(manifest, entries)
  const script = 'scripts/security/materialize-sql-proposals.mjs'
  if (!git(['show', tree + ':' + script]).equals(fs.readFileSync(fileURLToPath(import.meta.url)))) throw Error('MATERIALIZER_NOT_PINNED_TO_TREE')
  const parent = fs.realpathSync(os.tmpdir())
  for (let p = parent;; p = path.dirname(p)) {
    if (fs.existsSync(path.join(p, '.git'))) throw Error('TEMP_PARENT_INSIDE_REPOSITORY')
    if (path.dirname(p) === p) break
  }
  const target = fs.mkdtempSync(path.join(parent, prefix))
  localRoot(target)
  const archive = path.join(target, 'snapshot.tar')
  fs.writeFileSync(archive, git(['archive', '--format=tar', tree]), { flag: 'wx' })
  cp.execFileSync('tar', ['-xf', archive, '-C', target], { env, windowsHide: true })
  for (const e of entries) if (blob(regular(target, e.path)) !== e.oid) throw Error('ARCHIVE_CONTENT_MISMATCH')
  for (const f of manifest.Files) {
    const bytes = regular(target, f.packagedPath)
    if (sha256(bytes) !== f.sha256) throw Error('PACKAGED_PAYLOAD_HASH_MISMATCH')
    // Parent directories were proven regular by the identical packaged path. Never overwrite an existing target.
    fs.writeFileSync(path.join(target, f.materializedPath), bytes, { flag: 'wx', mode: Number.parseInt(f.originalMode.slice(-3), 8) })
  }
  fs.writeFileSync(path.join(target, receiptName), JSON.stringify({ SchemaVersion: 1, Purpose: 'EXPLICIT_DISPOSABLE_LOCAL_REVIEW_ONLY', SourceTree: tree, Nonce: crypto.randomBytes(32).toString('hex'), Entries: entries }, null, 2) + '\n', { flag: 'wx' })
  return verifyMaterialization(target)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 5 || process.argv[2] !== '--prepare-local' || process.argv[3] !== '--tree') throw Error('USAGE: --prepare-local --tree <exact-40-hex-tree>; no output option; no execution')
    console.log(JSON.stringify(materialize(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), process.argv[4])))
  } catch (e) {
    console.error('REFUSED ' + e.message.split('\n')[0]); process.exitCode = 2
  }
}
