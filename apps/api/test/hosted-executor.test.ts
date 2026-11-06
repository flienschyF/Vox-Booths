// Offline only: no SQL engine, socket, hosted project or credential is used. All references are synthetic.
import { describe, expect, test } from 'bun:test'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadMigrations, executeMigrations } from '../db/migration-plan'
import { migrationDriver } from '../db/migration-driver'
import { HOSTED_IDENTITY_PIN, prepareHostedMigrationPlan, projectRefSha256, type HostedIdentityPin } from '../db/hosted-migration-plan'
import { assertActiveTrustPolicy, assessHostedPrivileges, expectedMemberships, readTrustPolicyRecord, MAX_APPROVAL_DAYS,
  type ActiveTrustPolicy, type HostedPrivilegeFacts } from '../db/hosted-trust-policy'
import { applyHosted, main as applyMain, parseHostedApplyArgs, hostedPrivilegeGate, verifyHostedIdentity, HostedApplyRefusal } from '../db/apply-hosted'
import { fakeMigrationClient } from './helpers/migration-client'

const REF = 'abcdefghijklmnopqrst', SECRET = 'synthetic-unit-only-DO_NOT_ECHO'
const target = {
  format: 'voxbazaar-supabase-review-v1', projectName: 'voxbazaar-development-us-east-1', projectRef: REF,
  region: 'us-east-1', environment: 'development', dedicatedProject: true, database: 'postgres', schema: 'voxbazaar',
  sessionPoolerHostname: 'aws-0-us-east-1.pooler.supabase.com',
}
const pin: HostedIdentityPin = { projectName: target.projectName, projectRefSha256: projectRefSha256(REF), sessionPoolerHostname: target.sessionPoolerHostname }
const NOW = new Date('2026-11-10T00:00:00Z')
const approved = {
  format: 'voxbazaar-dev-admin-temp-acceptance-v1', status: 'APPROVED', scope: 'development', productionExcluded: true,
  projectName: pin.projectName, projectRefSha256: pin.projectRefSha256, operatorRole: 'postgres', bootstrapSuperuser: 'supabase_admin',
  accepted: { publicTempInheritance: true, creatorAdminMemberships: true },
  approvedBy: 'synthetic-owner', approvedAt: '2026-11-09T00:00:00Z', expiresAt: '2026-12-09T00:00:00Z',
}
const inactive = { ...approved, status: 'NOT_APPROVED', approvedBy: null, approvedAt: null, expiresAt: null }
// Owner approval (flienschyF, 2026-11-06): development project only, 30 days. See docs/database/policies/ACTIVATION.md.
const OWNER_APPROVAL = { approvedBy: 'flienschyF', approvedAt: '2026-11-06T13:44:00Z', expiresAt: '2026-12-06T13:44:00Z' } as const
// The record exactly as reviewed and merged in PR #50 (NOT_APPROVED). Activation may change only the four approval fields.
const REVIEWED_INACTIVE_RECORD = {
  format: 'voxbazaar-dev-admin-temp-acceptance-v1', status: 'NOT_APPROVED', scope: 'development', productionExcluded: true,
  projectName: 'voxbazaar-development-us-east-1', projectRefSha256: '7762fd6c04b815fb794364d90bef7d680099da562cf2d161710c689e973c596b',
  operatorRole: 'postgres', bootstrapSuperuser: 'supabase_admin', accepted: { publicTempInheritance: true, creatorAdminMemberships: true },
  approvedBy: null, approvedAt: null, expiresAt: null,
  notes: "INACTIVE. Proposed for activation (see ACTIVATION.md); the owner has not approved this policy. Activation changes only status, approvedBy, approvedAt and expiresAt (at most 90 days after approvedAt; 30 days recommended), and only on the owner's explicit approval. Development project only; never valid for production.",
} as const
const sessionEnv = {
  NODE_ENV: 'staging', DATABASE_SCHEMA: 'voxbazaar', DATABASE_CONNECTION_MODE: 'session', DATABASE_SSL_CA_FILE: 'C:\\synthetic\\root-ca.crt',
  MIGRATION_DATABASE_URL: `postgres://vb_migrator.${REF}:${SECRET}@${target.sessionPoolerHostname}:5432/postgres`,
}
const policy: ActiveTrustPolicy = assertActiveTrustPolicy(approved, pin, NOW)
const goodFacts = (): HostedPrivilegeFacts => ({
  migrator_owner: true, app_owner: false, app_migrator: false, app_memberships: false, app_ddl: false, app_other_ddl: false,
  app_db_ddl: false, app_temp: true, public_temp: true, app_direct_temp: false, memberships: expectedMemberships(policy),
})

async function withTarget<T>(fn: (dir: string, file: string, digest: string) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), 'vb-hosted-apply-'))
  try {
    const file = join(dir, 'target-review.json')
    await writeFile(file, JSON.stringify(target))
    const digest = prepareHostedMigrationPlan(await loadMigrations(), target, pin).reviewDigest
    return await fn(dir, file, digest)
  } finally { await rm(dir, { recursive: true, force: true }) }
}
const args = (file: string, digest: string, extra: string[] = []) =>
  ['--apply', '--confirm-reviewed-migrations', '--target-review-file', file, '--review-digest', digest, ...extra]
async function refusal(fn: () => Promise<unknown>) {
  try { await fn() } catch (e) { expect(e).toBeInstanceOf(HostedApplyRefusal); return e as HostedApplyRefusal }
  throw new Error('Expected a hosted refusal')
}

describe('committed development-only trust policy record', () => {
  test('is the owner approval: flienschyF, 2026-11-06T13:44:00Z, 30 days, development project only', async () => {
    const record: any = await readTrustPolicyRecord()
    expect(record.status).toBe('APPROVED')
    expect(record.approvedBy).toBe(OWNER_APPROVAL.approvedBy)
    expect(record.approvedAt).toBe(OWNER_APPROVAL.approvedAt); expect(record.expiresAt).toBe(OWNER_APPROVAL.expiresAt)
    expect(Date.parse(record.expiresAt) - Date.parse(record.approvedAt)).toBe(30 * 86400_000)
    expect(record.scope).toBe('development'); expect(record.productionExcluded).toBe(true)
    expect(record.projectName).toBe(HOSTED_IDENTITY_PIN.projectName)
    expect(record.projectRefSha256).toBe(HOSTED_IDENTITY_PIN.projectRefSha256)
  })
  test('the committed approval is valid only inside its own window (fixed dates, no wall clock)', async () => {
    const record: any = await readTrustPolicyRecord(), approvedAt = Date.parse(OWNER_APPROVAL.approvedAt), expiresAt = Date.parse(OWNER_APPROVAL.expiresAt)
    expect(assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, new Date(approvedAt))).toEqual({ projectName: 'voxbazaar-development-us-east-1',
      projectRefSha256: HOSTED_IDENTITY_PIN.projectRefSha256, operatorRole: 'postgres', bootstrapSuperuser: 'supabase_admin', expiresAt: OWNER_APPROVAL.expiresAt })
    expect(() => assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, new Date(expiresAt - 1000))).not.toThrow()
    expect(() => assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, new Date(approvedAt - 1000))).toThrow('approval window not current')
    expect(() => assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, new Date(expiresAt))).toThrow('approval window not current')
  })
  test('the committed approval does not authorize any other project', async () => {
    const record: any = await readTrustPolicyRecord(), inWindow = new Date(Date.parse(OWNER_APPROVAL.approvedAt) + 86400_000)
    expect(() => assertActiveTrustPolicy(record, pin, inWindow)).toThrow('project mismatch')
    expect(() => assertActiveTrustPolicy(record, { ...HOSTED_IDENTITY_PIN, projectName: 'voxbazaar-development' }, inWindow)).toThrow('project mismatch')
  })
  test('a complete, current, development-only approval for the exact project is accepted', () => {
    expect(policy).toMatchObject({ operatorRole: 'postgres', bootstrapSuperuser: 'supabase_admin', expiresAt: approved.expiresAt })
    expect(Object.isFrozen(policy)).toBe(true)
  })
  test.each([
    ['not approved', { status: 'NOT_APPROVED' }], ['pending', { status: 'PENDING' }], ['lower-case', { status: 'approved' }],
    ['production scope', { scope: 'production' }], ['production not excluded', { productionExcluded: false }],
    ['other project name', { projectName: 'voxbazaar-development' }], ['other reference', { projectRefSha256: 'a'.repeat(64) }],
    ['no approver', { approvedBy: null }], ['blank approver', { approvedBy: '  ' }],
    ['approval in the future', { approvedAt: '2026-11-11T00:00:00Z' }], ['expired', { expiresAt: '2026-11-09T12:00:00Z' }],
    ['window longer than 90 days', { expiresAt: '2027-03-01T00:00:00Z' }], ['non-UTC timestamp', { expiresAt: '2026-12-09' }],
    ['operator is an app role', { operatorRole: 'vb_owner' }], ['operator equals superuser', { operatorRole: 'supabase_admin' }],
    ['invalid role name', { bootstrapSuperuser: 'Supabase Admin' }],
    ['partial acceptance', { accepted: { publicTempInheritance: true } }],
    ['extra acceptance', { accepted: { publicTempInheritance: true, creatorAdminMemberships: true, rls: false } }],
    ['unknown field', { override: true }], ['wrong format', { format: 'v0' }],
  ])('refuses %s', (_label, change) => {
    expect(() => assertActiveTrustPolicy({ ...approved, ...change }, pin, NOW)).toThrow('Hosted trust policy is not active')
  })
  test('the maximum approval window is 90 days', () => {
    expect(MAX_APPROVAL_DAYS).toBe(90)
    expect(() => assertActiveTrustPolicy({ ...approved, expiresAt: '2027-02-07T00:00:00Z' }, pin, NOW)).not.toThrow()
  })
})

describe('committed activation (ACTIVATION.md) against the reviewed PR #50 record', () => {
  test('differs from the reviewed NOT_APPROVED record in exactly status, approvedBy, approvedAt and expiresAt', async () => {
    const record: any = await readTrustPolicyRecord()
    expect(Object.keys(record)).toEqual(Object.keys(REVIEWED_INACTIVE_RECORD))
    expect(Object.keys(record).filter(k => JSON.stringify(record[k]) !== JSON.stringify((REVIEWED_INACTIVE_RECORD as any)[k])).sort())
      .toEqual(['approvedAt', 'approvedBy', 'expiresAt', 'status'])
    expect(record).toMatchObject({ status: 'APPROVED', ...OWNER_APPROVAL })
  })
  test('the reviewed inactive record itself stays refused', () => {
    expect(() => assertActiveTrustPolicy(REVIEWED_INACTIVE_RECORD, HOSTED_IDENTITY_PIN, NOW)).toThrow('status is not APPROVED')
  })
  test('the committed window is within the 90-day maximum and would be refused if stretched past it', async () => {
    const record: any = await readTrustPolicyRecord(), at = new Date(Date.parse(OWNER_APPROVAL.approvedAt) + 86400_000)
    expect(Date.parse(record.expiresAt) - Date.parse(record.approvedAt)).toBeLessThanOrEqual(MAX_APPROVAL_DAYS * 86400_000)
    const stretched = new Date(Date.parse(record.approvedAt) + 91 * 86400_000).toISOString().replace(/\.\d+Z$/, 'Z')
    expect(() => assertActiveTrustPolicy({ ...record, expiresAt: stretched }, HOSTED_IDENTITY_PIN, at)).toThrow('approval window not current')
  })
  test.each([
    ['production scope', { scope: 'production' }], ['production allowed', { productionExcluded: false }],
    ['another project name', { projectName: 'voxbazaar-development' }], ['another reference hash', { projectRefSha256: 'f'.repeat(64) }],
    ['another operator', { operatorRole: 'vb_bootstrap_operator' }], ['another superuser', { bootstrapSuperuser: 'postgres_admin' }],
    ['narrowed acceptance', { accepted: { publicTempInheritance: true, creatorAdminMemberships: false } }],
    ['revoked status', { status: 'NOT_APPROVED' }], ['removed approver', { approvedBy: null }],
    ['approval moved into the future', { approvedAt: '2026-12-01T00:00:00Z' }], ['date-only expiry', { expiresAt: '2026-12-06' }],
  ])('the committed approval with %s is refused', async (_label, change) => {
    const record: any = await readTrustPolicyRecord(), at = new Date(Date.parse(OWNER_APPROVAL.approvedAt) + 86400_000)
    expect(() => assertActiveTrustPolicy({ ...record, ...change }, HOSTED_IDENTITY_PIN, at)).toThrow('Hosted trust policy is not active')
  })
  test('the committed record keeps the SHA-256 binding, production exclusion, roles and both accepted conditions', async () => {
    const record: any = await readTrustPolicyRecord()
    expect(record).toMatchObject({ scope: 'development', productionExcluded: true, projectRefSha256: HOSTED_IDENTITY_PIN.projectRefSha256,
      projectName: HOSTED_IDENTITY_PIN.projectName, operatorRole: 'postgres', bootstrapSuperuser: 'supabase_admin',
      accepted: { publicTempInheritance: true, creatorAdminMemberships: true } })
  })
})

describe('hosted privilege assessment keeps every local denial and accepts only the exact shape', () => {
  test('the expected bootstrap shape passes', () => {
    expect(assessHostedPrivileges(goodFacts(), policy)).toEqual({ violations: [], hostedPrivilegeChecksPassed: true })
  })
  test.each([
    ['runtime owner membership', { app_owner: true }], ['runtime migrator membership', { app_migrator: true }],
    ['runtime memberships', { app_memberships: true }], ['runtime schema DDL', { app_ddl: true }],
    ['runtime other DDL', { app_other_ddl: true }], ['runtime database CREATE', { app_db_ddl: true }],
    ['migrator without owner', { migrator_owner: false }],
    ['TEMP not from PUBLIC', { public_temp: false }], ['no TEMP evidence', { app_temp: undefined }],
    ['direct TEMP grant', { app_direct_temp: true }], ['unknown direct TEMP', { app_direct_temp: undefined }],
  ])('refuses %s', (_label, change) => {
    expect(assessHostedPrivileges({ ...goodFacts(), ...change } as any, policy).hostedPrivilegeChecksPassed).toBe(false)
  })
  test('refuses any extra, missing, duplicated or altered membership', () => {
    const base = goodFacts()
    const cases = [
      [...base.memberships, { role: 'vb_app', member: 'authenticator', grantor: 'postgres', admin_option: false, set_option: true, inherit_option: false }],
      [...base.memberships, { role: 'pg_read_all_data', member: 'vb_app', grantor: 'supabase_admin', admin_option: false, set_option: true, inherit_option: true }],
      base.memberships.slice(1),
      [...base.memberships, base.memberships[0]!],
      base.memberships.map((m, i) => i === 0 ? { ...m, set_option: true } : m),
      base.memberships.map((m, i) => i === 3 ? { ...m, inherit_option: true } : m),
      base.memberships.map((m, i) => i === 3 ? { ...m, admin_option: true } : m),
      base.memberships.map((m, i) => i === 0 ? { ...m, grantor: 'postgres' } : m),
    ]
    for (const memberships of cases) expect(assessHostedPrivileges({ ...base, memberships }, policy).hostedPrivilegeChecksPassed).toBe(false)
  })
  test('the gate reads facts on the driver connection and refuses with safe codes only', async () => {
    const connection: any = { unsafe: async (sql: string) => sql.includes('pg_auth_members') ? expectedMemberships(policy)
      : [{ public_temp: true, app_direct_temp: true }] }
    const local = { migrator_owner: true, app_owner: false, app_migrator: false, app_memberships: false, app_ddl: false, app_other_ddl: false, app_db_ddl: false, app_temp: true }
    const e = await refusal(() => hostedPrivilegeGate(policy)(connection, local))
    expect(e.category).toBe('PRIVILEGES'); expect(e.details).toContain('runtime-direct-temp-grant')
    connection.unsafe = async (sql: string) => sql.includes('pg_auth_members') ? expectedMemberships(policy) : [{ public_temp: true, app_direct_temp: false }]
    await expect(hostedPrivilegeGate(policy)(connection, local)).resolves.toBeUndefined()
  })
})

describe('driver hook: hosted gate is opt-in and fail-closed; local default unchanged', () => {
  test('a refusing gate stops before any migration SQL or history receipt', async () => {
    const fake = fakeMigrationClient(); let seen: any
    const driver = migrationDriver(fake.client, { hostedPrivilegeGate: async (_c, facts) => { seen = facts; throw new HostedApplyRefusal('PRIVILEGES') } })
    await expect(executeMigrations(driver, await loadMigrations())).rejects.toThrow('PRIVILEGES')
    expect(fake.executed).toEqual([]); expect(fake.receipts).toEqual([]); expect(seen).toMatchObject({ migrator_owner: true })
    expect(fake.state.locked).toBe(false)
  })
  test('without options the strict local policy still refuses inherited PUBLIC TEMP', async () => {
    const fake = fakeMigrationClient(); fake.state.fault = 'runtime-temp'
    await expect(executeMigrations(migrationDriver(fake.client), await loadMigrations())).rejects.toThrow('PUBLIC TEMP')
    expect(fake.executed).toEqual([])
  })
})

describe('hosted executor arguments', () => {
  const digest = 'b'.repeat(64)
  test('requires every flag exactly once', () => {
    expect(parseHostedApplyArgs(args('t.json', digest))).toEqual({ targetFile: 't.json', reviewDigest: digest, evidenceFile: undefined })
    expect(parseHostedApplyArgs(args('t.json', digest, ['--evidence-file', 'e.json'])).evidenceFile).toBe('e.json')
  })
  test.each([
    [[]], [['--apply']], [['--apply', '--confirm-reviewed-migrations', '--target-review-file', 't.json']],
    [['--confirm-reviewed-migrations', '--target-review-file', 't.json', '--review-digest', 'b'.repeat(64)]],
    [args('t.json', 'B'.repeat(64))], [args('t.json', 'b'.repeat(63))], [args('t.json', 'b'.repeat(64), ['--apply'])],
    [args('t.json', 'b'.repeat(64), ['--force'])], [args('t.json', 'b'.repeat(64), ['--trust-policy-file', 'x.json'])],
    [args('t.json', 'b'.repeat(64), ['--evidence-file'])], [['--apply', '--confirm-reviewed-migrations', '--target-review-file', '--review-digest', 'b'.repeat(64)]],
  ])('refuses %j', input => {
    expect(() => parseHostedApplyArgs(input)).toThrow(HostedApplyRefusal)
  })
})

describe('hosted executor gates run in order and refuse before connecting', () => {
  const never = async () => { throw new Error('connect must not be called') }
  test('a target that does not match the committed pin is refused', () => withTarget(async (_d, file, digest) => {
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, digest)), sessionEnv, { trustPolicy: approved, connect: never, now: () => NOW }))
    expect(e.category).toBe('TARGET_REVIEW')
  }))
  test('a digest that does not match the target and manifest is refused', () => withTarget(async (_d, file) => {
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, 'c'.repeat(64))), sessionEnv, { pin, trustPolicy: approved, connect: never, now: () => NOW }))
    expect(e.category).toBe('DIGEST_MISMATCH')
  }))
  test('a NOT_APPROVED record blocks execution', () => withTarget(async (_d, file, digest) => {
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, digest)), sessionEnv, { pin, trustPolicy: inactive, connect: never, now: () => NOW }))
    expect(e.category).toBe('TRUST_POLICY_NOT_ACTIVE')
  }))
  test('the committed approval does not authorize a different (synthetic) project', () => withTarget(async (_d, file, digest) => {
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, digest)), sessionEnv, { pin, connect: never, now: () => NOW }))
    expect(e.category).toBe('TRUST_POLICY_NOT_ACTIVE')
  }))
  test('an expired approval blocks execution', () => withTarget(async (_d, file, digest) => {
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, digest)), sessionEnv,
      { pin, trustPolicy: approved, connect: never, now: () => new Date('2026-12-10T00:00:00Z') }))
    expect(e.category).toBe('TRUST_POLICY_NOT_ACTIVE')
  }))
  test.each([
    ['direct mode', { DATABASE_CONNECTION_MODE: 'direct' }],
    ['TLS disabled', { DATABASE_SSL_MODE: 'disable' }],
    ['runtime URL present', { DATABASE_URL: 'postgres://vb_app:x@localhost/postgres' }],
    ['administrative role', { MIGRATION_DATABASE_URL: sessionEnv.MIGRATION_DATABASE_URL.replace('vb_migrator.', 'postgres.') }],
    ['transaction pooler', { MIGRATION_DATABASE_URL: sessionEnv.MIGRATION_DATABASE_URL.replace(':5432', ':6543') }],
  ])('%s is refused at connection review', (_label, change) => withTarget(async (_d, file, digest) => {
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, digest)), { ...sessionEnv, ...change } as any,
      { pin, trustPolicy: approved, connect: never, now: () => NOW }))
    expect(e.category).toBe('CONNECTION_REVIEW')
  }))
  test('after connecting, a non-migrator identity is refused read-only and the client is closed', () => withTarget(async (_d, file, digest) => {
    let closed = false, queries = 0
    const client: any = async () => { queries++; return [{ role: 'postgres', login: 'postgres', database: 'postgres', version: 170011, schema_owner: 'vb_owner', api_role_access: false }] }
    client.close = async () => { closed = true }
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, digest)), sessionEnv, { pin, trustPolicy: approved, connect: async () => client, now: () => NOW }))
    expect(e.category).toBe('IDENTITY'); expect(e.details).toContain('not-vb_migrator'); expect(queries).toBe(1); expect(closed).toBe(true)
  }))
  test.each([
    ['PostgreSQL 16', { version: 160013 }, 'postgres-17-required'],
    ['wrong schema owner', { schema_owner: 'postgres' }, 'schema-owner'],
    ['Data API role access to voxbazaar', { api_role_access: true }, 'data-api-role-access-to-voxbazaar'],
    ['wrong database', { database: 'other' }, 'database'],
  ])('identity check refuses %s', async (_label, change, detail) => {
    const client: any = async () => [{ role: 'vb_migrator', login: 'vb_migrator', database: 'postgres', version: 170011, schema_owner: 'vb_owner', api_role_access: false, ...change }]
    const e = await refusal(() => verifyHostedIdentity(client))
    expect(e.category).toBe('IDENTITY'); expect(e.details).toContain(detail)
  })
})

describe('evidence path is validated before any connection or migration', () => {
  // An ACTIVE synthetic policy and a valid target, so only the evidence check can stop the run.
  const live = { pin, trustPolicy: approved, now: () => NOW }
  test('an existing evidence file is refused before connecting and left untouched', () => withTarget(async (dir, file, digest) => {
    const evidence = join(dir, 'existing-evidence.json'), original = '{"keep":"exactly this"}\n'
    await writeFile(evidence, original)
    let connects = 0
    const e = await refusal(() => applyMain(args(file, digest, ['--evidence-file', evidence]), sessionEnv,
      { ...live, connect: async () => { connects++; throw new Error('must not connect') } }))
    expect(e.category).toBe('EVIDENCE'); expect(connects).toBe(0)
    expect(await readFile(evidence, 'utf8')).toBe(original)
    expect(e.message).not.toContain(dir); expect(e.message).not.toContain('existing-evidence')
  }))
  test('an existing directory at the evidence path is refused before connecting', () => withTarget(async (dir, file, digest) => {
    let connects = 0
    const e = await refusal(() => applyMain(args(file, digest, ['--evidence-file', dir]), sessionEnv,
      { ...live, connect: async () => { connects++; throw new Error('must not connect') } }))
    expect(e.category).toBe('EVIDENCE'); expect(connects).toBe(0)
  }))
  test('a missing parent directory is refused before connecting (the later write would fail after the apply)', () => withTarget(async (dir, file, digest) => {
    let connects = 0
    const e = await refusal(() => applyMain(args(file, digest, ['--evidence-file', join(dir, 'missing', 'evidence.json')]), sessionEnv,
      { ...live, connect: async () => { connects++; throw new Error('must not connect') } }))
    expect(e.category).toBe('EVIDENCE'); expect(connects).toBe(0)
  }))
  test('a new path in an existing directory passes the check and later refusals still record evidence', () => withTarget(async (dir, file, digest) => {
    const evidence = join(dir, 'new-evidence.json')
    const e = await refusal(() => applyMain(args(file, digest, ['--evidence-file', evidence]), sessionEnv,
      { ...live, connect: async () => { throw new Error('provider failure') } }))
    expect(e.category).toBe('CONNECTION')
    expect(JSON.parse(await readFile(evidence, 'utf8'))).toMatchObject({ result: 'REFUSED', category: 'CONNECTION', exitCode: 1 })
  }))
})

describe('secret-safe output', () => {
  test('refusals and evidence never contain the password, URL, host or plain reference', () => withTarget(async (dir, file, digest) => {
    const evidence = join(dir, 'evidence.json')
    let caught: any
    try { await applyMain(args(file, digest, ['--evidence-file', evidence]), sessionEnv, { pin, trustPolicy: inactive, connect: async () => { throw new Error(sessionEnv.MIGRATION_DATABASE_URL) }, now: () => NOW }) }
    catch (e) { caught = e }
    expect(caught).toBeInstanceOf(HostedApplyRefusal)
    const text = String(caught.message) + JSON.stringify(caught.details) + await readFile(evidence, 'utf8')
    expect(JSON.parse(await readFile(evidence, 'utf8'))).toMatchObject({ result: 'REFUSED', category: 'TRUST_POLICY_NOT_ACTIVE', exitCode: 1 })
    for (const forbidden of [SECRET, 'postgres://', target.sessionPoolerHostname, REF]) expect(text).not.toContain(forbidden)
  }))
  test('a provider error at connection time is reported only by category', () => withTarget(async (_d, file, digest) => {
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, digest)), sessionEnv,
      { pin, trustPolicy: approved, connect: async () => { throw new Error('FATAL ' + sessionEnv.MIGRATION_DATABASE_URL) }, now: () => NOW }))
    expect(e.category).toBe('CONNECTION'); expect(e.message).not.toContain(SECRET); expect(e.message).not.toContain('postgres://')
  }))
})
