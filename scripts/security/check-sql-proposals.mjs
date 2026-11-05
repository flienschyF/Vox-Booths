// Source-only guard: no SQL driver, credentials, or database access.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const proposals = path.join(root, 'docs/database/proposals')
function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error('Proposal/workflow symlinks require review.')
    return entry.isDirectory() ? walk(full) : [full]
  })
}
const executableDrafts = walk(proposals).filter(file => /\.(?:sql|ts|tsx|js|jsx|mjs|cjs|ps1|sh|bat|cmd|py)$/i.test(file))
if (executableDrafts.length) {
  throw new Error('Executable drafts found in the documentation-only proposal directory: '
    + executableDrafts.map(file => path.relative(proposals, file)).join(', '))
}
const manifest = JSON.parse(fs.readFileSync(path.join(proposals, 'archive-manifest.json'), 'utf8').replace(/^\uFEFF/, ''))
for (const archive of manifest.Archives) {
  const absolute = path.resolve(root, archive.archivePath)
  if (!absolute.startsWith(proposals + path.sep) || !absolute.endsWith('.sql.proposal.txt')) throw new Error('Invalid proposal archive path.')
  if (!fs.lstatSync(absolute).isFile() || fs.lstatSync(absolute).isSymbolicLink()) throw new Error('Invalid proposal archive file.')
  const digest = crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex')
  if (digest !== archive.sha256) throw new Error('Proposal archive changed; obtain a separate database review.')
}
const entries = ['package.json', 'apps/api/package.json', 'apps/web/package.json', 'apps/mobile/package.json', 'apps/api/db/migrate.ts']
const workflows = path.join(root, '.github/workflows')
if (fs.existsSync(workflows)) entries.push(...walk(workflows).map(file => path.relative(root, file)))
for (const entry of entries) {
  const absolute = path.join(root, entry)
  if (!fs.existsSync(absolute)) continue
  const text = fs.readFileSync(absolute, 'utf8')
  const executableText = entry.endsWith('package.json') ? JSON.stringify(JSON.parse(text).scripts || {}) : text
  if (/docs[\\/]+database[\\/]+proposals|\.sql\.proposal\.txt/i.test(executableText)) {
    throw new Error('A proposal is referenced by an execution entry point; review ' + entry + '.')
  }
}
console.log('SQL proposal guard passed: ' + manifest.Archives.length + ' unchanged documentation archives; no executable drafts or execution-entry references.')
