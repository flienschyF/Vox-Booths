// VoxBazaar Step 0.1 offline evidence verifier (Supabase Development, migrations 0001-0007).
//
// OFFLINE ONLY: no network, no database, no environment variables, no .env files.
// It executes ONLY the pinned de52f03 digest code from a separately exported, hash-verified copy (--base).
// Output is an allowlisted JSON summary: hashes, key NAMES, booleans and field NAMES.
// It never prints the plain project reference, file contents, passwords, tokens or URLs.
//
// Exit codes: 0 PASS · 1 FAIL (a check failed) · 2 usage/input error · 3 pinned base export failed integrity.
import { readFileSync, existsSync } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const PINNED_COMMIT = 'de52f03605f92d9d5edd7b09cb2e4ab2e2af1ab4'
const EXPECTED_DIGEST = '61102af01211cfcaa15f45fa1fc6a8b28c80567789a5d1323eeaa2e747d748a5'
const PIN = { projectName: 'voxbazaar-development-us-east-1',
  projectRefSha256: '7762fd6c04b815fb794364d90bef7d680099da562cf2d161710c689e973c596b',
  sessionPoolerHostname: 'aws-0-us-east-1.pooler.supabase.com' }
/** SHA-256 of the exact de52f03 blobs this tool executes or reads. Any other export is refused (exit 3). */
const PINNED_FILES: Record<string, string> = {
  'apps/api/db/hosted-migration-plan.ts': 'ca24eb1d981ff7bfdf1f7c39ee9b2d178d6edc148679c4c50cc3a6f3601b458c',
  'apps/api/db/migration-plan.ts': '1a5404488f3c8c9a0c6f1ba15e20931d9266f7e434d1c437087545b97b0b96dc',
  'apps/api/db/migration-sql-policy.ts': '910e36ea79a26a0f99c488eef04ba0ee357686d3fe472f9404882e19249a9927',
  'apps/api/src/lib/database-config.ts': '8db17dfbacc0f80d74944e3466a28124f3712e68f153a7c11ef97ed11b3b106e',
  'apps/api/db/migrations/manifest.json': 'ec3968d3bd5e7de3ac3b90ee0b4d9751bda1483c4f22bf7e5571236f35e70762',
  'docs/database/policies/dev-admin-temp-acceptance.json': 'e89dd34a0f7b375c0ad57b65c0ee6230dc5905d9ae194b15b09321d9bfe8eac1',
}
const EXECUTOR_KEYS = ['format','result','observedAt','projectName','projectRefSha256','reviewDigest','serverVersionNum',
  'migrationsApplied','historyMatchesManifest','trustPolicyExpiresAt','exitCode']
// Reported receipt window (0001 at 13:54:31Z, 0007 at 13:54:45Z); the executor writes evidence just after.
const APPLY_WINDOW = ['2026-11-09T13:54:31Z', '2026-11-09T14:00:00Z']

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')
class Exit extends Error { constructor(readonly code: number, readonly category: string) { super(category) } }
const readJson = (path: string, label: string) => {
  if (!existsSync(path)) throw new Exit(2, label + '_NOT_FOUND')
  const bytes = readFileSync(path)
  if (bytes.length > 65536) throw new Exit(2, label + '_TOO_LARGE')
  try { return { bytes, value: JSON.parse(bytes.toString('utf8')) } } catch { throw new Exit(2, label + '_NOT_JSON') }
}

async function loadBase(base: string) {
  const files: Record<string, boolean> = {}
  for (const [rel, expected] of Object.entries(PINNED_FILES)) {
    const p = join(base, rel); files[rel] = existsSync(p) && sha(readFileSync(p)) === expected
  }
  if (Object.values(files).some(ok => !ok)) throw Object.assign(new Exit(3, 'BASE_INTEGRITY_FAILED'), { files })
  const mod = (rel: string) => import(pathToFileURL(resolve(base, rel)).href)
  const { loadMigrations } = await mod('apps/api/db/migration-plan.ts')
  const plan = await mod('apps/api/db/hosted-migration-plan.ts')
  let migrations: any[]
  // loadMigrations itself verifies every SQL file against the manifest checksums and the migration SQL policy.
  try { migrations = await loadMigrations(pathToFileURL(resolve(base, 'apps/api/db/migrations') + '/')) }
  catch { throw Object.assign(new Exit(3, 'BASE_MIGRATIONS_FAILED'), { files }) }
  const pinOk = plan.HOSTED_IDENTITY_PIN.projectName === PIN.projectName && plan.HOSTED_IDENTITY_PIN.projectRefSha256 === PIN.projectRefSha256 &&
    plan.HOSTED_IDENTITY_PIN.sessionPoolerHostname === PIN.sessionPoolerHostname
  if (!pinOk || migrations.length !== 7) throw Object.assign(new Exit(3, 'BASE_PIN_OR_MANIFEST_UNEXPECTED'), { files })
  const policy = JSON.parse(readFileSync(join(base, 'docs/database/policies/dev-admin-temp-acceptance.json'), 'utf8'))
  return { plan, migrations, files, policyExpiresAt: String(policy.expiresAt) }
}

export async function verify(o: { base: string; target: string; executor: string; packageCopy: string;
  pin?: typeof PIN; expectedDigest?: string; mode?: 'real' | 'self-test' }) {
  const b = await loadBase(o.base), pin = o.pin ?? PIN, expectedDigest = o.expectedDigest ?? EXPECTED_DIGEST
  const t = readJson(o.target, 'TARGET_REVIEW'), ex = readJson(o.executor, 'EXECUTOR_EVIDENCE'), pk = readJson(o.packageCopy, 'PACKAGE_EVIDENCE')
  const checks: Record<string, boolean> = {}
  let matchesPin = false
  try { b.plan.validateHostedTargetReview(t.value, pin); matchesPin = true } catch { /* refused by the pinned validator */ }
  checks['targetReview.matchesPin'] = matchesPin
  let recomputed: string | null = null
  if (matchesPin) recomputed = b.plan.prepareHostedMigrationPlan(b.migrations, t.value, pin).reviewDigest
  checks['digest.matchesExpected'] = recomputed === expectedDigest
  const e = ex.value ?? {}
  const expectations: Record<string, unknown> = { format: 'voxbazaar-hosted-apply-evidence-v1', result: 'APPLIED', projectName: pin.projectName,
    projectRefSha256: pin.projectRefSha256, reviewDigest: expectedDigest, serverVersionNum: 170011, historyMatchesManifest: true,
    trustPolicyExpiresAt: b.policyExpiresAt, exitCode: 0 }
  for (const [k, v] of Object.entries(expectations)) checks['executor.' + k] = e[k] === v
  checks['executor.migrationsApplied'] = JSON.stringify(e.migrationsApplied) === JSON.stringify(b.migrations.map((m: any) => m.name))
  const observed = Date.parse(e.observedAt)
  checks['executor.observedAtInApplyWindow'] = Number.isFinite(observed) && observed >= Date.parse(APPLY_WINDOW[0]) && observed <= Date.parse(APPLY_WINDOW[1])
  const unexpectedKeys = Object.keys(e).filter(k => !EXECUTOR_KEYS.includes(k)), missingKeys = EXECUTOR_KEYS.filter(k => !(k in e))
  checks['executor.exactKeySet'] = !unexpectedKeys.length && !missingKeys.length
  const p = pk.value ?? {}, fields = [...new Set([...Object.keys(e), ...Object.keys(p)])].sort()
  const differingFields = fields.filter(k => JSON.stringify(e[k]) !== JSON.stringify(p[k]))
  checks['packageCopy.identicalToExecutorEvidence'] = differingFields.length === 0
  const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
  return {
    tool: 'voxbazaar-step0-verifier', version: 1, mode: o.mode ?? 'real', pinnedCommit: PINNED_COMMIT,
    base: { verified: true, files: b.files, migrations: b.migrations.map((m: any) => m.id + ':' + m.sha256.slice(0, 12)) },
    targetReview: { fileSha256: sha(t.bytes), keys: Object.keys(t.value ?? {}).sort(), hasDirectHostname: 'directHostname' in (t.value ?? {}) },
    digest: { expected: expectedDigest, recomputed },
    executorEvidence: { fileSha256: sha(ex.bytes), unexpectedKeys, missingKeys },
    packageCopy: { fileSha256: sha(pk.bytes), differingFields },
    checks, failedChecks, status: failedChecks.length ? 'FAIL' : 'PASS',
  }
}

async function selfTest(base: string) {
  // Synthetic fixtures only. The synthetic reference is NOT a real project; it is pinned here by its own hash.
  const here = dirname(fileURLToPath(import.meta.url)), fx = (f: string) => join(here, 'fixtures', f)
  const synthetic = { ...PIN, projectRefSha256: sha('syntheticselftest000') }
  const s = (name: string, expectStatus: string, mustFail: string[], r: any) => {
    const ok = r.status === expectStatus && mustFail.every(c => r.failedChecks.includes(c)) && (expectStatus === 'FAIL' || r.failedChecks.length === 0)
    return { scenario: name, expected: expectStatus, got: r.status, failedChecks: r.failedChecks, ok }
  }
  // Digest of fixtures/synthetic-target.json + the pinned manifest under the synthetic pin, as computed by the pinned code.
  const synDigest = '8d2020718d53a1d8e18c9543bc0732085b7b4c273130bce5d235bd5181b11c5d'
  const run = (executor: string, packageCopy: string, pin = synthetic) => verify({ base, target: fx('synthetic-target.json'), executor: fx(executor), packageCopy: fx(packageCopy), pin, expectedDigest: synDigest, mode: 'self-test' })
  const fixtureDigestOk = JSON.parse(readFileSync(fx('synthetic-executor-pass.json'), 'utf8')).reviewDigest === synDigest
  const results = [
    s('S1 consistent synthetic artifacts', 'PASS', [], await run('synthetic-executor-pass.json', 'synthetic-package-copy.json')),
    s('S2 executor evidence with a different project hash', 'FAIL', ['executor.projectRefSha256', 'packageCopy.identicalToExecutorEvidence'], await run('synthetic-executor-tampered.json', 'synthetic-package-copy.json')),
    s('S3 package copy altered (digest field)', 'FAIL', ['packageCopy.identicalToExecutorEvidence'], await run('synthetic-executor-pass.json', 'synthetic-package-copy-altered.json')),
    s('S4 synthetic target against the COMMITTED pin', 'FAIL', ['targetReview.matchesPin', 'digest.matchesExpected'], await verify({ base, target: fx('synthetic-target.json'), executor: fx('synthetic-executor-pass.json'), packageCopy: fx('synthetic-package-copy.json'), mode: 'self-test' })),
  ]
  const allOk = fixtureDigestOk && results.every(r => r.ok)
  return { tool: 'voxbazaar-step0-verifier', version: 1, mode: 'self-test', syntheticDigest: synDigest, fixtureDigestOk, scenarios: results, status: allOk ? 'SELF-TEST PASS' : 'SELF-TEST FAIL', allOk }
}

const args = process.argv.slice(2)
const get = (name: string) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] && !args[i + 1]!.startsWith('--') ? args[i + 1] : undefined }
const allowed = new Set(['--base', '--target-review', '--executor-evidence', '--package-evidence', '--self-test'])
try {
  for (const a of args) if (a.startsWith('--') && !allowed.has(a)) throw new Exit(2, 'UNKNOWN_ARGUMENT')
  const base = get('--base'); if (!base) throw new Exit(2, 'BASE_REQUIRED')
  if (args.includes('--self-test')) {
    const r = await selfTest(resolve(base)); console.log(JSON.stringify(r, null, 2)); process.exitCode = r.allOk ? 0 : 1
  } else {
    const target = get('--target-review'), executor = get('--executor-evidence'), packageCopy = get('--package-evidence')
    if (!target || !executor || !packageCopy) throw new Exit(2, 'TARGET_EXECUTOR_AND_PACKAGE_REQUIRED')
    const r = await verify({ base: resolve(base), target: resolve(target), executor: resolve(executor), packageCopy: resolve(packageCopy) })
    console.log(JSON.stringify(r, null, 2)); process.exitCode = r.status === 'PASS' ? 0 : 1
  }
} catch (e: any) {
  const code = e instanceof Exit ? e.code : 2, category = e instanceof Exit ? e.category : 'UNEXPECTED_ERROR'
  console.log(JSON.stringify({ tool: 'voxbazaar-step0-verifier', version: 1, status: 'ERROR', category, ...(e?.files ? { baseFiles: e.files } : {}) }, null, 2))
  process.exitCode = code
}
