import { createHash } from 'node:crypto'
import { loadDatabaseConfig, parseDatabaseUrl, type DatabaseEnvironment } from '../src/lib/database-config'
import type { Migration } from './migration-plan'

/**
 * The single hosted target this repository may ever plan for. The project reference itself is NOT committed:
 * only its SHA-256 is, so a review file must carry a reference whose hash matches. Every other project
 * (including the legacy one), region, name or pooler host is refused by construction.
 */
export interface HostedIdentityPin { projectName: string; projectRefSha256: string; sessionPoolerHostname: string }
export const HOSTED_IDENTITY_PIN: HostedIdentityPin = Object.freeze({
  projectName: 'voxbazaar-development-us-east-1',
  projectRefSha256: '7762fd6c04b815fb794364d90bef7d680099da562cf2d161710c689e973c596b',
  sessionPoolerHostname: 'aws-0-us-east-1.pooler.supabase.com',
})
export const projectRefSha256 = (ref: string) => createHash('sha256').update(ref, 'utf8').digest('hex')

/** Dashboard-sourced review input, never an enrollment token or execution authorization. */
export interface HostedTargetReview {
  format: 'voxbazaar-supabase-review-v1'
  projectName: string
  projectRef: string
  region: 'us-east-1'
  environment: 'development'
  dedicatedProject: true
  database: 'postgres'
  schema: 'voxbazaar'
  directHostname?: string
  sessionPoolerHostname: string
}
const refuse = (): never => { throw new Error('Invalid hosted review input; no connection or execution authorized') }

/**
 * `pin` exists only so offline tests can use synthetic fixtures without committing the real reference.
 * Every command-line entry point uses the committed HOSTED_IDENTITY_PIN.
 */
export function validateHostedTargetReview(value: unknown, pin: HostedIdentityPin = HOSTED_IDENTITY_PIN): HostedTargetReview {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return refuse()
  const t = value as HostedTargetReview
  const allowed = ['format','projectName','projectRef','region','environment','dedicatedProject','database','schema','directHostname','sessionPoolerHostname']
  if (Object.keys(t).some(k => !allowed.includes(k)) ||
      t.format !== 'voxbazaar-supabase-review-v1' || t.projectName !== pin.projectName ||
      typeof t.projectRef !== 'string' || !/^[a-z0-9]{20}$/.test(t.projectRef) ||
      projectRefSha256(t.projectRef) !== pin.projectRefSha256 ||
      t.region !== 'us-east-1' || t.environment !== 'development' || t.dedicatedProject !== true ||
      t.database !== 'postgres' || t.schema !== 'voxbazaar') return refuse()
  // The approved connection mode is the Session pooler; its exact host is pinned. Never infer it from the region.
  if (t.sessionPoolerHostname !== pin.sessionPoolerHostname ||
      !/^aws-[0-9]+-us-east-1\.pooler\.supabase\.com$/.test(t.sessionPoolerHostname)) return refuse()
  // A direct hostname may be recorded for reference only; it must belong to the same project and is never used.
  if (t.directHostname !== undefined && t.directHostname !== 'db.' + t.projectRef + '.supabase.co') return refuse()
  // Return a copy so subsequent mutation of the input cannot change a prepared review.
  return Object.freeze({ ...t })
}

/** Offline parsing only. Session pooler only. No secret-bearing return value, SQL imports or network operations. */
export function reviewHostedMigrationConnection(e: DatabaseEnvironment, input: unknown, pin: HostedIdentityPin = HOSTED_IDENTITY_PIN) {
  const target = validateHostedTargetReview(input, pin)
  if (e.DATABASE_URL || e.LOCAL_DISPOSABLE_TEST || e.DISPOSABLE_DATABASE_EVIDENCE ||
      e.LOCAL_DATABASE_WRITE_APPROVAL || e.DISPOSABLE_DATABASE_NAME || e.DATABASE_SCHEMA !== 'voxbazaar') return refuse()
  if (e.DATABASE_CONNECTION_MODE !== 'session') return refuse()
  const config = loadDatabaseConfig(e, 'migration'), url = parseDatabaseUrl(config.url)
  const username = decodeURIComponent(url.username)
  if (config.mode !== 'session' || config.tls !== 'verify-full' || url.port !== '5432' || !url.password ||
      decodeURIComponent(url.pathname.slice(1)) !== target.database) return refuse()
  if (url.hostname !== target.sessionPoolerHostname || username !== 'vb_migrator.' + target.projectRef) return refuse()
  return { mode: config.mode, role: 'vb_migrator', schema: config.schema, tls: config.tls,
    poolMax: config.max, identityVerified: false as const, executionAuthorized: false as const }
}

export function prepareHostedMigrationPlan(migrations: Migration[], input?: unknown, pin: HostedIdentityPin = HOSTED_IDENTITY_PIN) {
  const target = input === undefined ? null : validateHostedTargetReview(input, pin)
  const orderedTarget = target && Object.fromEntries(Object.entries(target).sort(([a],[b]) => a.localeCompare(b)))
  const manifest = migrations.map(({id,name,sha256}) => ({id,name,sha256}))
  return {
    kind: 'offline-supabase-migration-review' as const,
    target, reviewDigest: createHash('sha256').update(JSON.stringify({target:orderedTarget,manifest})).digest('hex'),
    migrations: manifest, executionAuthorized: false as const, databaseContacted: false as const,
    status: 'BLOCKED' as const,
    pending: [
      'independent-dashboard-project-identity-and-dedicated-development-confirmation',
      'fresh-approved-read-only-database-and-tls-observations',
      'data-api-off-and-private-schema-not-exposed',
      'actual-version-role-authority-memberships-and-inherited-extension-privileges',
      'explicit-admin-operator-policy-and-public-temp-risk-approval',
      'post-bootstrap-owner-runtime-history-and-truncate-denial-checks',
      'reviewed-hosted-executor-with-target-binding-and-separate-human-execution-approval',
    ],
  }
}
