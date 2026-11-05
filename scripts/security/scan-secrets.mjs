// Build a disposable, allowlisted corpus; never scan the live repository directory.
// Usage: node scripts/security/scan-secrets.mjs --gitleaks <binary> [--pdf-text-dir <temporary directory>]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
let scanner = 'gitleaks', pdfTextDir
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--gitleaks' && args[i + 1]) scanner = args[++i]
  else if (args[i] === '--pdf-text-dir' && args[i + 1]) pdfTextDir = path.resolve(args[++i])
  else throw new Error('Use --gitleaks <binary> and optionally --pdf-text-dir <temporary directory>.')
}
const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' }
// External configuration must not suppress findings in this audit.
delete env.GITLEAKS_CONFIG
delete env.GITLEAKS_CONFIG_TOML
const normalize = p => p.replaceAll('\\', '/')
const privatePath = p => {
  const n = normalize(p), base = path.posix.basename(n)
  if (/^database\.env(?:$|\.)/i.test(base)) return true
  if (/\.env(?:$|\.)/i.test(base) && base !== '.env.example') return true
  return /(^|\/)(?:\.aws|\.secrets|\.voxbazaar-private|secrets)(\/|$)/i.test(n)
    || /^(?:credentials\.json|service-account.*\.json|id_rsa|id_dsa|id_ecdsa|id_ed25519|\.netrc|_netrc|\.pypirc|\.pgpass|pgpass\.conf)$/i.test(base)
    || /\.(?:pem|key|p12|pfx|jks|keystore|mobileprovision)$/i.test(base)
}
function run(exe, argv, cwd = root, input) {
  return spawnSync(exe, argv, { cwd, env, input, maxBuffer: 128 * 1024 * 1024, windowsHide: true })
}
function git(argv, cwd = root) {
  const result = run('git', ['-c', 'safe.directory=' + cwd, '-C', cwd, ...argv], cwd)
  if (result.status !== 0) throw new Error('Git inspection failed; output withheld.')
  return result.stdout.toString('utf8')
}
function safeDestination(base, relative) {
  const target = path.resolve(base, relative)
  if (!target.startsWith(path.resolve(base) + path.sep)) throw new Error('Invalid corpus path.')
  return target
}
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'voxbazaar-secret-audit-'))
const corpus = path.join(output, 'corpus')
fs.mkdirSync(corpus)
const config = path.join(output, 'default-rules.toml')
fs.writeFileSync(config, '[extend]\nuseDefault = true\n')
const manifest = new Map(), skipped = [], blockedPrivatePaths = []
function add(relative, bytes, metadata) {
  if (bytes.includes(0)) { skipped.push({ ...metadata, reason: 'binary; inspect separately' }); return }
  const destination = safeDestination(corpus, relative)
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  fs.writeFileSync(destination, bytes)
  manifest.set(normalize(relative), { ...metadata, sha256: crypto.createHash('sha256').update(bytes).digest('hex') })
}
const refs = git(['for-each-ref', 'refs/heads', 'refs/tags', '--format=%(refname) %(objectname)']).trim().split('\n').filter(Boolean)
const commits = git(['rev-list', '--branches', '--tags']).trim().split('\n').filter(Boolean)
const objects = new Map()
for (const commit of commits) {
  for (const row of git(['ls-tree', '-r', '-z', commit]).split('\0').filter(Boolean)) {
    const tab = row.indexOf('\t'), [mode, type, oid] = row.slice(0, tab).split(' '), file = row.slice(tab + 1)
    if (type !== 'blob') continue
    if (mode === '120000') { skipped.push({ scope: 'history', file, reason: 'symlink not followed' }); continue }
    if (!objects.has(oid)) objects.set(oid, { paths: new Set(), commits: new Set() })
    objects.get(oid).paths.add(file)
    objects.get(oid).commits.add(commit)
  }
}
const allowed = []
for (const [oid, metadata] of objects) {
  const forbidden = [...metadata.paths].filter(privatePath)
  if (forbidden.length) {
    blockedPrivatePaths.push({ scope: 'history', blob: oid, paths: forbidden })
  } else allowed.push(oid)
}
if (allowed.length) {
  const batch = run('git', ['-C', root, 'cat-file', '--batch'], root, allowed.join('\n') + '\n')
  if (batch.status !== 0) throw new Error('Historical blob export failed; output withheld.')
  let offset = 0
  for (const oid of allowed) {
    const newline = batch.stdout.indexOf(10, offset)
    const [actualOid, type, length] = batch.stdout.subarray(offset, newline).toString('utf8').split(' ')
    if (actualOid !== oid || type !== 'blob') throw new Error('Unexpected historical blob header.')
    const size = Number(length), bytes = batch.stdout.subarray(newline + 1, newline + 1 + size)
    offset = newline + 1 + size + 1
    const metadata = objects.get(oid), paths = [...metadata.paths]
    add('history/' + oid + '/' + paths[0], bytes, { scope: 'history', blob: oid, paths, commits: [...metadata.commits] })
  }
}
const layout = git(['worktree', 'list', '--porcelain'])
const worktrees = layout.split('\n').filter(line => line.startsWith('worktree ')).map(line => line.slice(9))
const initialFileLists = new Map()
for (let i = 0; i < worktrees.length; i++) {
  const cwd = worktrees[i], realRoot = fs.realpathSync(cwd)
  const files = [...new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd).split('\0').filter(Boolean))]
  initialFileLists.set(cwd, [...files].sort())
  for (const file of files) {
    if (privatePath(file)) { blockedPrivatePaths.push({ scope: 'worktree', worktree: cwd, file }); continue }
    const absolute = safeDestination(cwd, file)
    if (!fs.existsSync(absolute)) { skipped.push({ scope: 'worktree', worktree: cwd, file, reason: 'missing' }); continue }
    const stat = fs.lstatSync(absolute)
    if (!stat.isFile() || stat.isSymbolicLink() || !fs.realpathSync(absolute).startsWith(realRoot + path.sep)) {
      skipped.push({ scope: 'worktree', worktree: cwd, file, reason: 'nonregular or external path; not followed' }); continue
    }
    add('worktrees/' + i + '/' + file, fs.readFileSync(absolute), { scope: 'worktree', worktree: cwd, file })
  }
}
if (pdfTextDir) {
  for (const entry of fs.readdirSync(pdfTextDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.txt') || privatePath(entry.name)) continue
    const absolute = safeDestination(pdfTextDir, entry.name)
    if (fs.lstatSync(absolute).isSymbolicLink()) continue
    add('pdf-text/' + entry.name, fs.readFileSync(absolute), { scope: 'pdf-text', file: entry.name })
  }
}
const versionResult = run(scanner, ['version'])
if (versionResult.status !== 0) throw new Error('Gitleaks unavailable. Install a verified release and pass --gitleaks <binary>.')
const scannerVersion = versionResult.stdout.toString('utf8').trim()
const rawReport = path.join(output, 'gitleaks-redacted.json')
const result = run(scanner, ['dir', corpus, '--config', config, '--gitleaks-ignore-path', output,
  '--ignore-gitleaks-allow', '--redact=100', '--no-banner', '--no-color', '--log-level', 'error',
  '--max-decode-depth', '2', '--report-format', 'json', '--report-path', rawReport])
if (![0, 1].includes(result.status) || !fs.existsSync(rawReport)) throw new Error('Secret scanner failed; raw output withheld.')
const rawFindings = JSON.parse(fs.readFileSync(rawReport, 'utf8'))
const findings = rawFindings.map(finding => {
  const file = normalize(finding.File)
  const key = [...manifest.keys()].find(candidate => file === candidate || file.endsWith('/' + candidate))
  if (!key) throw new Error('Scanner finding could not be mapped to its audited source.')
  return { rule: finding.RuleID, line: finding.StartLine, endLine: finding.EndLine, ...manifest.get(key) }
})
const changedDuringScan = []
for (const metadata of manifest.values()) {
  if (metadata.scope !== 'worktree') continue
  const absolute = safeDestination(metadata.worktree, metadata.file)
  if (!fs.existsSync(absolute) || !fs.lstatSync(absolute).isFile() || fs.lstatSync(absolute).isSymbolicLink()
    || !fs.realpathSync(absolute).startsWith(fs.realpathSync(metadata.worktree) + path.sep)) {
    changedDuringScan.push({ worktree: metadata.worktree, file: metadata.file }); continue
  }
  const digest = crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex')
  if (digest !== metadata.sha256) changedDuringScan.push({ worktree: metadata.worktree, file: metadata.file })
}
for (const cwd of worktrees) {
  const current = [...new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd).split('\0').filter(Boolean))].sort()
  if (JSON.stringify(current) !== JSON.stringify(initialFileLists.get(cwd))) {
    changedDuringScan.push({ worktree: cwd, reason: 'candidate file list changed during scan' })
  }
}
if (refs.join('\n') !== git(['for-each-ref', 'refs/heads', 'refs/tags', '--format=%(refname) %(objectname)']).trim()) {
  changedDuringScan.push({ reason: 'branch/tag refs changed during scan' })
}
const summary = {
  preparedOn: '2026-11-05', displayTimeZone: 'Asia/Irkutsk', scanner: 'Gitleaks', scannerVersion,
  rules: 'Unmodified built-in rules; no repository/custom suppressions or baseline; inline allow comments ignored; decoding depth 2',
  refs, reachableCommitCount: commits.length, uniqueHistoricalBlobCount: objects.size,
  worktrees, textUnitsScanned: manifest.size, blockedPrivatePaths, skipped, findings,
  sourceStableDuringScan: changedDuringScan.length === 0, changedDuringScan,
  sourceCorpusFingerprint: crypto.createHash('sha256').update(JSON.stringify([...manifest])).digest('hex'),
  limitations: ['Private environment files and credential stores are deliberately not opened.',
    'Ignored generated/dependency files are excluded; binary PDFs require text extraction and visual review.',
    'Dangling recovery objects and internal tool refs are not publication refs and are outside this branch scan.',
    'Pattern scanning cannot establish whether demo credentials were reused by a real service.']
}
fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(JSON.stringify({ output, scannerVersion, reachableCommits: commits.length,
  historicalBlobs: objects.size, textUnits: manifest.size, blockedPrivatePaths: blockedPrivatePaths.length,
  findings: findings.length, sourceStableDuringScan: changedDuringScan.length === 0, summary: path.join(output, 'summary.json') }))
process.exitCode = changedDuringScan.length ? 2 : findings.length || blockedPrivatePaths.length ? 1 : 0
