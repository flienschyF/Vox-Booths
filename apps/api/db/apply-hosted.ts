// HOSTED EXECUTOR for the single pinned Supabase development project (voxbazaar-development-us-east-1).
// Applies the reviewed versioned migrations through the existing driver. It refuses, before connecting, unless:
//   1. --apply, --confirm-reviewed-migrations, --target-review-file and --review-digest are all supplied exactly once;
//   2. the private review file matches the committed identity pin (name, SHA-256 of the reference, pooler host);
//   3. --review-digest equals the digest db:plan:hosted prints for that file and the current migration manifest;
//   4. the committed development-only ADMIN/TEMP trust policy record is APPROVED, current and for this project;
//   5. the migration connection is vb_migrator.<ref> over the pinned Session pooler, port 5432, TLS verify-full.
// After connecting it verifies identity read-only, then the driver checks live privileges against the policy.
// Output never includes URLs, hosts, passwords, the plain project reference or provider error text.
import { readFile, writeFile, lstat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { SQL } from 'bun'
import { loadMigrations, executeMigrations, pendingMigrations, type Migration } from './migration-plan'
import { migrationDriver, type ReservedConnection } from './migration-driver'
import { HOSTED_IDENTITY_PIN, prepareHostedMigrationPlan, reviewHostedMigrationConnection, validateHostedTargetReview,
  type HostedIdentityPin, type HostedTargetReview } from './hosted-migration-plan'
import { readTrustPolicyRecord, assertActiveTrustPolicy, assessHostedPrivileges, HOSTED_FACTS_SQL,
  type ActiveTrustPolicy, type HostedPrivilegeFacts, type MembershipFact } from './hosted-trust-policy'
import { loadDatabaseConfig, type DatabaseConfig, type DatabaseEnvironment } from '../src/lib/database-config'

export type RefusalCategory = 'ARGUMENTS' | 'TARGET_REVIEW' | 'DIGEST_MISMATCH' | 'TRUST_POLICY_NOT_ACTIVE' |
  'CONNECTION_REVIEW' | 'CONNECTION' | 'IDENTITY' | 'PRIVILEGES' | 'MIGRATION' | 'VERIFICATION' | 'EVIDENCE'
/** `details` are safe, fixed-vocabulary strings (role names, violation codes); never secrets or provider text. */
export class HostedApplyRefusal extends Error {
  constructor(readonly category: RefusalCategory, readonly details: string[] = []) {
    super('Hosted migration refused: ' + category); this.name = 'HostedApplyRefusal'
  }
}
const refuse = (category: RefusalCategory, details: string[] = []): never => { throw new HostedApplyRefusal(category, details) }

export interface HostedApplyDeps {
  /** Offline tests and the local rehearsal only. The command line always uses the committed pin. */
  pin?: HostedIdentityPin
  /** Offline tests and the local rehearsal only. The command line always reads the committed record. */
  trustPolicy?: unknown
  /** Local rehearsal only: supplies a client for a disposable cluster instead of the pinned hosted endpoint. */
  connect?: (config: DatabaseConfig, e: DatabaseEnvironment) => SQL | Promise<SQL>
  now?: () => Date
}
export interface HostedApplyArgs { targetFile: string; reviewDigest: string; evidenceFile?: string }
export interface HostedApplyEvidence {
  format: 'voxbazaar-hosted-apply-evidence-v1'
  result: 'APPLIED' | 'NO_PENDING'
  observedAt: string
  projectName: string
  projectRefSha256: string
  reviewDigest: string
  serverVersionNum: number
  migrationsApplied: string[]
  historyMatchesManifest: true
  trustPolicyExpiresAt: string
}

export function parseHostedApplyArgs(args: string[]): HostedApplyArgs {
  const seen = new Set<string>(), values: Record<string, string> = {}
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (seen.has(arg)) refuse('ARGUMENTS')
    seen.add(arg)
    if (arg === '--apply' || arg === '--confirm-reviewed-migrations') continue
    if (['--target-review-file', '--review-digest', '--evidence-file'].includes(arg)) {
      const value = args[i + 1]
      if (!value || value.startsWith('--')) refuse('ARGUMENTS')
      values[arg] = value!; i++; continue
    }
    refuse('ARGUMENTS')
  }
  if (!seen.has('--apply') || !seen.has('--confirm-reviewed-migrations') || !values['--target-review-file'] ||
      !/^[a-f0-9]{64}$/.test(values['--review-digest'] || '')) refuse('ARGUMENTS')
  return { targetFile: values['--target-review-file']!, reviewDigest: values['--review-digest']!, evidenceFile: values['--evidence-file'] }
}

async function readTarget(path: string, pin: HostedIdentityPin): Promise<HostedTargetReview> {
  try {
    const text = await readFile(path, 'utf8')
    if (Buffer.byteLength(text) > 16384) throw new Error()
    return validateHostedTargetReview(JSON.parse(text), pin)
  } catch { return refuse('TARGET_REVIEW') }
}

/** Read-only identity checks on the open connection, before the driver runs. */
export async function verifyHostedIdentity(client: SQL) {
  let row: any
  try {
    [row] = await client`select current_user as role, session_user as login, current_database() as database,
      current_setting('server_version_num')::int as version,
      (select pg_catalog.pg_get_userbyid(nspowner) from pg_catalog.pg_namespace where nspname = 'voxbazaar') as schema_owner,
      exists (select 1 from pg_catalog.pg_roles r cross join pg_catalog.pg_namespace n
        where n.nspname = 'voxbazaar' and r.rolname in ('anon','authenticated','service_role','authenticator')
          and (pg_catalog.has_schema_privilege(r.oid, n.oid, 'USAGE') or pg_catalog.has_schema_privilege(r.oid, n.oid, 'CREATE'))) as api_role_access`
  } catch { return refuse('IDENTITY') }
  const problems: string[] = []
  if (row?.role !== 'vb_migrator' || row?.login !== 'vb_migrator') problems.push('not-vb_migrator')
  if (row?.database !== 'postgres') problems.push('database')
  if (!(row?.version >= 170000 && row?.version < 180000)) problems.push('postgres-17-required')
  if (row?.schema_owner !== 'vb_owner') problems.push('schema-owner')
  if (row?.api_role_access !== false) problems.push('data-api-role-access-to-voxbazaar')
  if (problems.length) refuse('IDENTITY', problems)
  return { serverVersionNum: row.version as number }
}

/** The gate the driver calls with its own local facts; adds TEMP-source and membership facts, then assesses. */
export function hostedPrivilegeGate(policy: ActiveTrustPolicy) {
  return async (connection: ReservedConnection, localFacts: Record<string, boolean>) => {
    let temp: any, memberships: MembershipFact[]
    try {
      [temp] = await connection.unsafe(HOSTED_FACTS_SQL.temp)
      memberships = [...await connection.unsafe(HOSTED_FACTS_SQL.memberships)].map((m: any) => ({
        role: m.role, member: m.member, grantor: m.grantor, admin_option: m.admin_option, set_option: m.set_option, inherit_option: m.inherit_option }))
    } catch { return refuse('PRIVILEGES', ['facts-unreadable']) }
    const facts = { ...localFacts, public_temp: temp?.public_temp, app_direct_temp: temp?.app_direct_temp, memberships } as HostedPrivilegeFacts
    const result = assessHostedPrivileges(facts, policy)
    if (!result.hostedPrivilegeChecksPassed) refuse('PRIVILEGES', result.violations)
  }
}

export async function applyHosted(parsed: HostedApplyArgs, e: DatabaseEnvironment, deps: HostedApplyDeps = {}): Promise<HostedApplyEvidence> {
  const pin = deps.pin ?? HOSTED_IDENTITY_PIN, now = deps.now ?? (() => new Date())
  const target = await readTarget(parsed.targetFile, pin)
  let migrations: Migration[]
  try { migrations = await loadMigrations() } catch { return refuse('DIGEST_MISMATCH', ['manifest-invalid']) }
  if (prepareHostedMigrationPlan(migrations, target, pin).reviewDigest !== parsed.reviewDigest) refuse('DIGEST_MISMATCH')
  let policy: ActiveTrustPolicy
  try {
    policy = assertActiveTrustPolicy(deps.trustPolicy ?? await readTrustPolicyRecord(),
      { projectName: pin.projectName, projectRefSha256: pin.projectRefSha256 }, now())
  } catch { return refuse('TRUST_POLICY_NOT_ACTIVE') }
  let config: DatabaseConfig
  try { reviewHostedMigrationConnection(e, target, pin); config = loadDatabaseConfig(e, 'migration') }
  catch { return refuse('CONNECTION_REVIEW') }

  let client: SQL
  try {
    client = deps.connect ? await deps.connect(config, e)
      : (await import('../src/lib/database-client')).createDatabaseClient(config, e)
  } catch { return refuse('CONNECTION') }
  try {
    const identity = await verifyHostedIdentity(client)
    let applied: string[]
    try { applied = await executeMigrations(migrationDriver(client, { hostedPrivilegeGate: hostedPrivilegeGate(policy) }), migrations) }
    catch (error) { if (error instanceof HostedApplyRefusal) throw error; return refuse('MIGRATION') }
    // vb_migrator is NOINHERIT and holds no direct privileges; like the driver, read history as vb_owner,
    // here inside a READ ONLY transaction so verification can never write.
    let history: any[]
    try {
      history = await client.begin(async tx => {
        await tx.unsafe('set transaction read only')
        await tx.unsafe('set local role vb_owner')
        return [...await tx`select id, name, sha256 from voxbazaar.schema_migrations order by id`]
      })
    } catch { return refuse('VERIFICATION') }
    const receipts = history.map(({ id, name, sha256 }: any) => ({ id, name, sha256 }))
    if (receipts.length !== migrations.length || pendingMigrations(migrations, receipts).length) refuse('VERIFICATION')
    return {
      format: 'voxbazaar-hosted-apply-evidence-v1', result: applied.length ? 'APPLIED' : 'NO_PENDING', observedAt: now().toISOString(),
      projectName: pin.projectName, projectRefSha256: pin.projectRefSha256, reviewDigest: parsed.reviewDigest,
      serverVersionNum: identity.serverVersionNum, migrationsApplied: applied, historyMatchesManifest: true, trustPolicyExpiresAt: policy.expiresAt,
    }
  } finally {
    try { await client.close({ timeout: 5 }) } catch { /* the session is discarded either way */ }
  }
}

/**
 * The evidence file is written only after the apply. Check up front that it can be created, so a successful
 * apply is never reported as a failure and an existing file is never touched. Paths are never echoed.
 */
export async function assertEvidencePathAvailable(path: string) {
  const target = resolve(path)
  try { await lstat(target) } catch (error: any) {
    if (error?.code !== 'ENOENT') return refuse('EVIDENCE')
    try { if ((await lstat(dirname(target))).isDirectory()) return } catch { /* refused below */ }
    return refuse('EVIDENCE')
  }
  return refuse('EVIDENCE') // already exists (file, directory or link)
}

export async function main(args = process.argv.slice(2), e: DatabaseEnvironment = process.env, deps: HostedApplyDeps = {}) {
  const parsed = parseHostedApplyArgs(args)
  // Before any target, policy or connection work, and outside the try so no REFUSED record is written either.
  if (parsed.evidenceFile) await assertEvidencePathAvailable(parsed.evidenceFile)
  const writeEvidence = async (record: object) => {
    if (parsed.evidenceFile) await writeFile(parsed.evidenceFile, JSON.stringify(record, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
  }
  try {
    const evidence = await applyHosted(parsed, e, deps)
    await writeEvidence({ ...evidence, exitCode: 0 })
    return evidence
  } catch (error) {
    const category = error instanceof HostedApplyRefusal ? error.category : 'MIGRATION'
    try { await writeEvidence({ format: 'voxbazaar-hosted-apply-evidence-v1', result: 'REFUSED', category, observedAt: new Date().toISOString(), exitCode: 1 }) } catch { /* keep the original refusal */ }
    throw error instanceof HostedApplyRefusal ? error : new HostedApplyRefusal('MIGRATION')
  }
}

if (import.meta.main) {
  try {
    const evidence = await main()
    console.log(JSON.stringify({ result: evidence.result, migrationsApplied: evidence.migrationsApplied, serverVersionNum: evidence.serverVersionNum }))
  } catch (error) {
    const category = error instanceof HostedApplyRefusal ? error.category : 'ARGUMENTS'
    console.error('Hosted migration refused or failed [' + category + ']. Nothing is retried. Inspect migration history read-only before any further attempt.')
    process.exitCode = 1
  }
}
