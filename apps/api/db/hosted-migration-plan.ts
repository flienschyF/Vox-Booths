import { createHash } from 'node:crypto'
import { loadDatabaseConfig, parseDatabaseUrl, type DatabaseEnvironment } from '../src/lib/database-config'
import type { Migration } from './migration-plan'

/** Dashboard-sourced review input, never an enrollment token or execution authorization. */
export interface HostedTargetReview {
  format: 'voxbazaar-supabase-review-v1'
  projectName: 'voxbazaar-development'
  projectRef: string
  region: 'us-east-2'
  environment: 'development'
  dedicatedProject: true
  database: 'postgres'
  schema: 'voxbazaar'
  directHostname?: string
  sessionPoolerHostname?: string
}
const refuse = (): never => { throw new Error('Invalid hosted review input; no connection or execution authorized') }
export function validateHostedTargetReview(value: unknown): HostedTargetReview {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return refuse()
  const t = value as HostedTargetReview
  const allowed = ['format','projectName','projectRef','region','environment','dedicatedProject','database','schema','directHostname','sessionPoolerHostname']
  if (Object.keys(t).some(k => !allowed.includes(k)) ||
      t.format !== 'voxbazaar-supabase-review-v1' || t.projectName !== 'voxbazaar-development' ||
      typeof t.projectRef !== 'string' || !/^[a-z0-9]{20}$/.test(t.projectRef) ||
      t.region !== 'us-east-2' || t.environment !== 'development' || t.dedicatedProject !== true ||
      t.database !== 'postgres' || t.schema !== 'voxbazaar' || (!t.directHostname && !t.sessionPoolerHostname)) return refuse()
  // Validate supplied endpoint metadata; never infer a pooler host from the region.
  if (t.directHostname !== undefined && t.directHostname !== 'db.' + t.projectRef + '.supabase.co') return refuse()
  if (t.sessionPoolerHostname !== undefined && (typeof t.sessionPoolerHostname !== 'string' ||
      !/^aws-[0-9]+-us-east-2\.pooler\.supabase\.com$/.test(t.sessionPoolerHostname))) return refuse()
  // Return a copy so subsequent mutation of the input cannot change a prepared review.
  return Object.freeze({ ...t })
}

/** Offline parsing only. No secret-bearing return value, SQL imports or network operations. */
export function reviewHostedMigrationConnection(e: DatabaseEnvironment, input: unknown) {
  const target = validateHostedTargetReview(input)
  if (e.DATABASE_URL || e.LOCAL_DISPOSABLE_TEST || e.DISPOSABLE_DATABASE_EVIDENCE ||
      e.LOCAL_DATABASE_WRITE_APPROVAL || e.DISPOSABLE_DATABASE_NAME || e.DATABASE_SCHEMA !== 'voxbazaar') return refuse()
  const config = loadDatabaseConfig(e, 'migration'), url = parseDatabaseUrl(config.url)
  const username = decodeURIComponent(url.username)
  if (config.tls !== 'verify-full' || url.port !== '5432' || !url.password ||
      decodeURIComponent(url.pathname.slice(1)) !== target.database) return refuse()
  if (config.mode === 'direct') {
    if (!target.directHostname || url.hostname !== target.directHostname || username !== 'vb_migrator') return refuse()
  } else if (!target.sessionPoolerHostname || url.hostname !== target.sessionPoolerHostname ||
      username !== 'vb_migrator.' + target.projectRef) return refuse()
  return { mode: config.mode, role: 'vb_migrator', schema: config.schema, tls: config.tls,
    poolMax: config.max, identityVerified: false as const, executionAuthorized: false as const }
}

export function prepareHostedMigrationPlan(migrations: Migration[], input?: unknown) {
  const target = input === undefined ? null : validateHostedTargetReview(input)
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
