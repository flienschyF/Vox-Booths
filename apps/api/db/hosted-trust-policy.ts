/**
 * Development-only ADMIN/TEMP trust policy for the hosted Supabase development project.
 *
 * Supabase's managed services require PUBLIC TEMP on the database, so vb_app inherits TEMP; and PostgreSQL 16+
 * records an ADMIN membership from the bootstrap superuser to the role that created vb_owner/vb_migrator/vb_app.
 * The local-disposable policy forbids both. This module does NOT relax that policy. It defines a separate,
 * narrower hosted assessment that passes only when:
 *   1. a committed approval record has status APPROVED, development scope, an unexpired window of at most
 *      90 days, an approver, and the exact project name and reference hash; and
 *   2. live catalog facts match the accepted shape exactly (TEMP only from PUBLIC; exactly the expected
 *      memberships). Any other membership, grant or difference fails closed.
 * The committed record starts as NOT_APPROVED; activating it is a separate, owner-approved change.
 */
import { readFile } from 'node:fs/promises'
import { assessMigrationPrivileges, type MigrationPrivilegeFacts } from './migration-privileges'

export const TRUST_POLICY_PATH = new URL('../../../docs/database/policies/dev-admin-temp-acceptance.json', import.meta.url)
export const MAX_APPROVAL_DAYS = 90
// The only operator and bootstrap superuser observed on the pinned project (read-only preflight, 2026-11-06).
// Pinned so an approval record cannot quietly accept a different role's creator-ADMIN grants.
export const HOSTED_OPERATOR_ROLE = 'postgres'
export const HOSTED_BOOTSTRAP_SUPERUSER = 'supabase_admin'
// Only the project owner may approve this development risk acceptance. Changing this list is itself a reviewed change.
export const POLICY_APPROVERS: readonly string[] = Object.freeze(['flienschyF'])
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
// Whole-second UTC only, e.g. 2026-11-06T13:30:00Z. No offsets, no fractional seconds, no date-only values.
const UTC_SECOND = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/
/** Parses a whole-second UTC timestamp, rejecting impossible dates such as 2026-02-30T00:00:00Z. */
export function parseUtcSecond(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const m = UTC_SECOND.exec(value)
  if (!m) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== value.slice(0, 19) + '.000Z') return null
  return ms
}
const APP_ROLES = ['vb_owner', 'vb_migrator', 'vb_app'] as const
const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/

export interface TrustPolicyRecord {
  format: 'voxbazaar-dev-admin-temp-acceptance-v1'
  status: 'NOT_APPROVED' | 'APPROVED'
  scope: 'development'
  productionExcluded: true
  projectName: string
  projectRefSha256: string
  operatorRole: string
  bootstrapSuperuser: string
  accepted: { publicTempInheritance: true; creatorAdminMemberships: true }
  approvedBy: string | null
  approvedAt: string | null
  expiresAt: string | null
  notes?: string
}
export interface ActiveTrustPolicy { projectName: string; projectRefSha256: string; operatorRole: string; bootstrapSuperuser: string; expiresAt: string }

export class TrustPolicyError extends Error {
  constructor(readonly reason: string) { super('Hosted trust policy is not active: ' + reason); this.name = 'TrustPolicyError' }
}

export async function readTrustPolicyRecord(path: URL = TRUST_POLICY_PATH): Promise<unknown> {
  try {
    const text = await readFile(path, 'utf8')
    if (Buffer.byteLength(text) > 16384) throw new Error()
    return JSON.parse(text)
  } catch { throw new TrustPolicyError('record unreadable') }
}

/** Fails closed unless the record is a complete, current, development-only approval for exactly this project. */
export function assertActiveTrustPolicy(value: unknown, expected: { projectName: string; projectRefSha256: string }, now: Date = new Date()): ActiveTrustPolicy {
  const fail = (reason: string): never => { throw new TrustPolicyError(reason) }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('invalid record')
  const r = value as TrustPolicyRecord
  const allowed = ['format','status','scope','productionExcluded','projectName','projectRefSha256','operatorRole','bootstrapSuperuser','accepted','approvedBy','approvedAt','expiresAt','notes']
  if (Object.keys(r).some(k => !allowed.includes(k)) || r.format !== 'voxbazaar-dev-admin-temp-acceptance-v1') return fail('invalid record')
  if (r.status !== 'APPROVED') return fail('status is not APPROVED')
  if (r.scope !== 'development' || r.productionExcluded !== true) return fail('scope must be development only')
  if (r.projectName !== expected.projectName || r.projectRefSha256 !== expected.projectRefSha256) return fail('project mismatch')
  if (typeof r.operatorRole !== 'string' || !ROLE_NAME.test(r.operatorRole) || typeof r.bootstrapSuperuser !== 'string' ||
      !ROLE_NAME.test(r.bootstrapSuperuser) || r.operatorRole === r.bootstrapSuperuser ||
      (APP_ROLES as readonly string[]).includes(r.operatorRole)) return fail('invalid roles')
  if (r.operatorRole !== HOSTED_OPERATOR_ROLE || r.bootstrapSuperuser !== HOSTED_BOOTSTRAP_SUPERUSER) return fail('invalid roles')
  if (!r.accepted || r.accepted.publicTempInheritance !== true || r.accepted.creatorAdminMemberships !== true ||
      Object.keys(r.accepted).length !== 2) return fail('accepted facts incomplete')
  if (typeof r.approvedBy !== 'string' || !GITHUB_LOGIN.test(r.approvedBy) || !POLICY_APPROVERS.includes(r.approvedBy)) return fail('approver not authorized')
  const approved = parseUtcSecond(r.approvedAt), expires = parseUtcSecond(r.expiresAt), at = now.getTime()
  if (approved === null || expires === null || !(expires > approved)) return fail('invalid approval window')
  if (expires - approved > MAX_APPROVAL_DAYS * 86400_000) return fail('approval window longer than ' + MAX_APPROVAL_DAYS + ' days')
  if (!Number.isFinite(at) || !(approved <= at) || !(at < expires)) return fail('approval window not current')
  return Object.freeze({ projectName: r.projectName, projectRefSha256: r.projectRefSha256, operatorRole: r.operatorRole,
    bootstrapSuperuser: r.bootstrapSuperuser, expiresAt: r.expiresAt as string }) // validated by parseUtcSecond above
}

export interface MembershipFact { role: string; member: string; grantor: string; admin_option: boolean; set_option: boolean; inherit_option: boolean }
export interface HostedPrivilegeFacts extends MigrationPrivilegeFacts {
  public_temp: boolean
  app_direct_temp: boolean
  memberships: MembershipFact[]
}

/** The only memberships involving vb_* that the accepted policy allows, as created by bootstrap/roles.sql. */
export function expectedMemberships(policy: ActiveTrustPolicy): MembershipFact[] {
  return [
    ...APP_ROLES.map(role => ({ role, member: policy.operatorRole, grantor: policy.bootstrapSuperuser, admin_option: true, set_option: false, inherit_option: false })),
    { role: 'vb_owner', member: 'vb_migrator', grantor: policy.operatorRole, admin_option: false, set_option: true, inherit_option: false },
  ]
}
const key = (m: MembershipFact) => [m.role, m.member, m.grantor, m.admin_option, m.set_option, m.inherit_option].join('|')

/** Pure assessment of live catalog facts. Returns violations; the hosted executor refuses unless there are none. */
export function assessHostedPrivileges(facts: HostedPrivilegeFacts | undefined, policy: ActiveTrustPolicy) {
  const violations = [...assessMigrationPrivileges(facts, 'supabase-hosted-review').violations]
  // TEMP is accepted only when it comes from PUBLIC; any direct grant to vb_app is outside the policy.
  if (facts?.app_temp !== true || facts?.public_temp !== true) violations.push('hosted-temp-not-from-public')
  if (facts?.app_direct_temp !== false) violations.push('runtime-direct-temp-grant')
  const actual = new Set((facts?.memberships || []).map(key)), wanted = new Set(expectedMemberships(policy).map(key))
  if (actual.size !== (facts?.memberships || []).length) violations.push('duplicate-memberships')
  for (const m of wanted) if (!actual.has(m)) violations.push('missing-membership:' + m)
  for (const m of actual) if (!wanted.has(m)) violations.push('unexpected-membership:' + m)
  return { violations, hostedPrivilegeChecksPassed: violations.length === 0 }
}

/** Read-only catalog queries for the facts above. Uses only catalog reads; no function calls with side effects. */
export const HOSTED_FACTS_SQL = {
  temp: `select
      exists (select 1 from pg_catalog.pg_database d
        cross join lateral pg_catalog.aclexplode(coalesce(d.datacl, pg_catalog.acldefault('d', d.datdba))) a
        where d.datname = current_database() and a.grantee = 0 and a.privilege_type = 'TEMPORARY') as public_temp,
      exists (select 1 from pg_catalog.pg_database d
        cross join lateral pg_catalog.aclexplode(coalesce(d.datacl, pg_catalog.acldefault('d', d.datdba))) a
        join pg_catalog.pg_roles r on r.oid = a.grantee
        where d.datname = current_database() and r.rolname = 'vb_app' and a.privilege_type = 'TEMPORARY') as app_direct_temp`,
  memberships: `select m.roleid::regrole::text as role, m.member::regrole::text as member, m.grantor::regrole::text as grantor,
      m.admin_option, m.set_option, m.inherit_option
    from pg_catalog.pg_auth_members m
    where m.roleid in (select oid from pg_catalog.pg_roles where rolname in ('vb_owner','vb_migrator','vb_app'))
       or m.member in (select oid from pg_catalog.pg_roles where rolname in ('vb_owner','vb_migrator','vb_app'))
    order by 1, 2, 3`,
}
