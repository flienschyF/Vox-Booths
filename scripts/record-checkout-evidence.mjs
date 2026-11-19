// Records local source/test evidence only. Does not execute tests or access databases/providers.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, join, relative } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const git = (cwd, args) => execFileSync('git', ['-c', `safe.directory=${cwd.replaceAll('\\', '/')}`, ...args], { cwd, encoding: 'utf8' })
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const original = json(join(root, 'tmp/original-worktrees.json'))
const prior = json(join(root, 'docs/PHASE_1_5_CHECKOUT_EVIDENCE.json'))
const preserved = Object.fromEntries(Object.entries(original).map(([name, entry]) => {
  const changed = Object.entries(entry.files).filter(([file, sha]) => hash(join(entry.root, file)) !== sha).map(([file]) => file)
  const currentFiles = git(entry.root, ['ls-files', '--modified', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean)
  const unexpected = currentFiles.filter(file => !(file in entry.files))
  return [name, { root: entry.root, filesChecked: Object.keys(entry.files).length, unchangedHashes: Object.keys(entry.files).length - changed.length,
    changed, unexpected, observedConcurrentSha256: Object.fromEntries([...changed, ...unexpected].map(file => [file, hash(join(entry.root, file))])),
    head: git(entry.root, ['rev-parse', 'HEAD']).trim(), branch: git(entry.root, ['branch', '--show-current']).trim() }]
}))
const allowedDrift = { frontend: { changed: ['apps/web/src/lib/checkoutSubmission.ts', 'apps/web/src/state/cart.tsx'], unexpected: ['apps/web/src/lib/secureRandom.ts', 'apps/web/tests/unit/secure-random.test.mjs'] }, phase1: { changed: [], unexpected: [] } }
for (const [name, entry] of Object.entries(preserved)) {
  if (entry.changed.some(file => !allowedDrift[name].changed.includes(file)) || entry.unexpected.some(file => !allowedDrift[name].unexpected.includes(file))) throw new Error('Unreviewed original-worktree drift; stop and inspect')
}
const migrations = git(root, ['diff', '--name-only', '--', 'apps/api/db']).trim()
if (migrations) throw new Error('Unexpected database source change')
git(root, ['diff', '--check'])

const backendDir = join(root, 'tmp/validation-1794213834688')
const frontendDir = join(root, 'tmp/validation-1794214065696')
const backendLog = readFileSync(join(backendDir, 'backend-offline.log'), 'utf8')
const bunPasses = [...backendLog.matchAll(/^\s+(\d+) pass\r?$/gm)].map(match => Number(match[1]))
if (bunPasses.at(-1) !== 624 || [...backendLog.matchAll(/^\s+(\d+) fail\r?$/gm)].some(match => Number(match[1]))) throw new Error('Backend test summary mismatch')
const nodeCounts = file => {
  const text = readFileSync(file, 'utf8')
  const count = name => Number(text.match(new RegExp(`\\b${name} (\\d+)`))?.[1] ?? NaN)
  return { tests: count('tests'), passed: count('pass'), failed: count('fail'), skipped: count('skipped') }
}
const unit = nodeCounts(join(frontendDir, 'web-unit-contract.log'))
const browser = nodeCounts(join(frontendDir, 'checkout-browser.log'))
if (unit.passed !== 65 || unit.failed || unit.skipped || browser.passed !== 12 || browser.failed || browser.skipped) throw new Error('Frontend test summary mismatch')
const results = [...json(join(backendDir, 'results.json')).filter(result => ['backend-offline', 'api-typecheck'].includes(result.label)), ...json(join(frontendDir, 'results.json'))]
if (results.some(result => result.exitCode !== 0)) throw new Error('A final check did not pass')
const logs = results.map(result => ({ ...result, log: relative(root, result.log).replaceAll('\\', '/'), sha256: hash(result.log) }))
const modified = git(root, ['ls-files', '--modified', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean)
const generatedNames = ['docs/PHASE_1_6_CHECKOUT_EVIDENCE.json', 'docs/PHASE_1_6_CHECKOUT_PROVENANCE.json']
const files = [...new Set([...modified, ...generatedNames])].sort().map(file => {
  if (generatedNames.includes(file)) return { file, generatedEvidence: true }
  const finalSha256 = hash(join(root, file))
  const p1 = prior.phase1.sourceSha256[file], p15 = prior.integrationSourceSha256[file]
  const source = p1 ? 'Phase 1' : p15 ? 'Phase 1.5' : file.startsWith('docs/PHASE_1_5_') ? 'Phase 1.5 report' : 'Reviewed base or new Phase 1.6 file'
  const reviewedInputSha256 = p1 || p15 || null
  return { file, source, reviewedInputSha256, finalSha256, unchangedFromReviewedOverlay: reviewedInputSha256 ? reviewedInputSha256 === finalSha256 : null }
})
writeFileSync(join(root, generatedNames[1]), JSON.stringify({ base: git(root, ['rev-parse', 'HEAD']).trim(), originalWorktrees: preserved, originalUncommittedSha256: original, files }, null, 2) + '\n')
writeFileSync(join(root, generatedNames[0]), JSON.stringify({
  reviewDate: '2026-11-09', timezone: 'Asia/Irkutsk', branch: git(root, ['branch', '--show-current']).trim(), worktree: root,
  status: 'PHASE_1_6_IMPLEMENTED_REVIEW_REQUIRED', phase2Recommendation: 'BLOCKED_PENDING_ACCEPTANCE_AND_SEPARATELY_AUTHORIZED_RELEASE_VALIDATION',
  results: { backend: { outerPassed: bunPasses.at(-1), outerFailed: 0, isolatedChildPassed: bunPasses.slice(0, -1), note: 'Outer count includes wrapper tests; not a unique-case total.' }, frontendUnitContract: unit, offlineBrowser: browser, apiTypeScript: 'PASS', webTypeScript: 'PASS', sharedTypeScript: 'PASS', productionWebBuild: 'PASS', diffWhitespace: 'PASS', migrationFileDiff: 'EMPTY' },
  logs, preservation: preserved, originalSourceWritesByThisPhase: false, observedConcurrentSourceDrift: true, provenance: generatedNames[1],
  boundaries: { supabaseConnections: false, actualDatabaseWrites: false, migrationsExecuted: false, migrationsChanged: false, realStripeCalls: false, realPaymentsOrTransfers: false, schedulerProvisioned: false, commits: false, pushes: false, merges: false, pullRequests: false },
  validationIsolation: { environmentFilesRefused: true, syntheticChildEnvironment: true, databaseFixtures: 'in-memory mocks', stripe: 'mocked API and mocked Stripe.js', browserOrigins: 'test-owned ephemeral loopback servers only', buildApiTarget: 'http://127.0.0.1:1', deploymentArtifact: false },
  earlierAttempts: ['The original immediate retry assertion was updated for durable backoff using its injected clock.', 'A fixed-port browser prerequisite failed; no cases ran and that attempt is excluded. Ephemeral isolated fixtures and a required-suite failure guard replaced it.', 'An overly broad order-read mock and an ellipsis test-selector encoding issue were corrected; final cases passed.', 'Frontend tests/build were repeated after storage-generation and shared-storage fail-closed changes.'],
  remainingDependencies: ['Accept the isolated candidate and reconcile the concurrently observed secureRandom/cart/submission changes without overwriting existing work.', 'Database-team migration lineage/grants/index-plan review and authorized disposable PostgreSQL lock/race validation.', 'Provision scheduler, runtime timeouts, webhook monitoring and reconciliation ownership.', 'Separately authorized Stripe test-mode/3DS/webhook/proxy checks and approved frontend runtime configuration.'],
}, null, 2) + '\n')
console.log(JSON.stringify({ originalFilesAudited: Object.values(preserved).reduce((sum, entry) => sum + entry.filesChecked, 0), candidateFiles: files.length, backendOuterPassed: 624, frontendPassed: unit.passed, browserPassed: browser.passed, phase1Unchanged: true, frontendConcurrentChangesPreserved: preserved.frontend.changed }))
