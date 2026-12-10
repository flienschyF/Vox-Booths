// Offline only: no SQL engine, socket, hosted project or credential is used. All references are synthetic.
import { describe, expect, test } from 'bun:test'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadMigrations, executeMigrations } from '../db/migration-plan'
import { migrationDriver } from '../db/migration-driver'
import { HOSTED_IDENTITY_PIN, prepareHostedMigrationPlan, projectRefSha256, type HostedIdentityPin } from '../db/hosted-migration-plan'
import { assertActiveTrustPolicy, assessHostedPrivileges, expectedMemberships, readTrustPolicyRecord, MAX_APPROVAL_DAYS,
  POLICY_APPROVERS, parseUtcSecond,
  type ActiveTrustPolicy, type HostedPrivilegeFacts } from '../db/hosted-trust-policy'
import { applyHosted, main as applyMain, parseHostedApplyArgs, hostedPrivilegeGate, verifyHostedIdentity, historyMatchesStopPoint, HostedApplyRefusal } from '../db/apply-hosted'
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
  approvedBy: 'flienschyF', approvedAt: '2026-11-09T00:00:00Z', expiresAt: '2026-12-09T00:00:00Z',
}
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

describe('committed development-only trust policy record (owner renewal, 2026-12-10)', () => {
  const APPROVED_AT = '2026-12-10T15:30:00Z', EXPIRES_AT = '2027-01-14T15:30:00Z'
  test('is exactly the owner-approved development record: protected fields unchanged, 35-day window (rollout 2027-01-07 + 7 days)', async () => {
    const record: any = await readTrustPolicyRecord()
    expect(record).toMatchObject({
      format: 'voxbazaar-dev-admin-temp-acceptance-v1', status: 'APPROVED', scope: 'development', productionExcluded: true,
      projectName: HOSTED_IDENTITY_PIN.projectName, projectRefSha256: HOSTED_IDENTITY_PIN.projectRefSha256,
      operatorRole: 'postgres', bootstrapSuperuser: 'supabase_admin',
      accepted: { publicTempInheritance: true, creatorAdminMemberships: true },
      approvedBy: 'flienschyF', approvedAt: APPROVED_AT, expiresAt: EXPIRES_AT,
    })
    expect(Object.keys(record).sort()).toEqual(['accepted','approvedAt','approvedBy','bootstrapSuperuser','expiresAt','format','notes',
      'operatorRole','productionExcluded','projectName','projectRefSha256','scope','status'])
    expect(Date.parse(EXPIRES_AT) - Date.parse(APPROVED_AT)).toBe(35 * 86400_000)
  })
  test('is active only inside its window and only for the pinned project', async () => {
    const record: any = await readTrustPolicyRecord(), at = (iso: string) => new Date(iso)
    expect(assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, at('2026-12-20T00:00:00Z'))).toEqual({ projectName: HOSTED_IDENTITY_PIN.projectName,
      projectRefSha256: HOSTED_IDENTITY_PIN.projectRefSha256, operatorRole: 'postgres', bootstrapSuperuser: 'supabase_admin', expiresAt: EXPIRES_AT })
    expect(() => assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, at(APPROVED_AT))).not.toThrow()
    expect(() => assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, at('2026-12-10T15:29:59Z'))).toThrow('approval window not current')
    expect(() => assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, at(EXPIRES_AT))).toThrow('approval window not current')
    expect(() => assertActiveTrustPolicy(record, HOSTED_IDENTITY_PIN, at('2027-02-01T00:00:00Z'))).toThrow('approval window not current')
    expect(() => assertActiveTrustPolicy(record, pin, at('2026-12-20T00:00:00Z'))).toThrow('project mismatch')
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
    ['unauthorized approver', { approvedBy: 'someone-else' }], ['approver with different case', { approvedBy: 'FlienschyF' }],
    ['approver with spaces', { approvedBy: ' flienschyF' }], ['approver as e-mail', { approvedBy: 'flienschy007@gmail.com' }],
    ['approval in the future', { approvedAt: '2026-11-11T00:00:00Z' }], ['expired', { expiresAt: '2026-11-09T12:00:00Z' }],
    ['window longer than 90 days', { expiresAt: '2027-03-01T00:00:00Z' }], ['non-UTC timestamp', { expiresAt: '2026-12-09' }],
    ['fractional seconds', { approvedAt: '2026-11-09T00:00:00.500Z' }], ['offset timestamp', { approvedAt: '2026-11-09T08:00:00+08:00' }],
    ['impossible date', { expiresAt: '2026-11-31T00:00:00Z' }], ['impossible time', { approvedAt: '2026-11-09T24:00:00Z' }],
    ['expiry before approval', { approvedAt: '2026-11-09T00:00:00Z', expiresAt: '2026-11-08T00:00:00Z' }],
    ['expiry equal to approval', { approvedAt: '2026-11-09T00:00:00Z', expiresAt: '2026-11-09T00:00:00Z' }],
    ['numeric timestamps', { approvedAt: 1794000000000 }],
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

describe('the committed approval cannot be stretched or repurposed', () => {
  const INSIDE = new Date('2026-11-20T00:00:00Z')
  const withDates = (record: any, approvedAt: string, days: number) => ({ ...record, approvedAt,
    expiresAt: new Date(Date.parse(approvedAt) + days * 86400_000).toISOString().replace(/\.\d+Z$/, 'Z') })
  test('a window of 90 days is the maximum; 91 days is refused', async () => {
    const record: any = await readTrustPolicyRecord()
    expect(() => assertActiveTrustPolicy(withDates(record, '2026-11-06T13:47:30Z', 90), HOSTED_IDENTITY_PIN, INSIDE)).not.toThrow()
    expect(() => assertActiveTrustPolicy(withDates(record, '2026-11-06T13:47:30Z', 91), HOSTED_IDENTITY_PIN, INSIDE)).toThrow('longer than 90 days')
  })
  test.each([
    ['production scope', { scope: 'production' }], ['production allowed', { productionExcluded: false }],
    ['another project name', { projectName: 'voxbazaar-development' }], ['another reference hash', { projectRefSha256: 'f'.repeat(64) }],
    ['another operator', { operatorRole: 'vb_bootstrap_operator' }], ['another superuser', { bootstrapSuperuser: 'postgres_admin' }],
    ['narrowed acceptance', { accepted: { publicTempInheritance: true, creatorAdminMemberships: false } }],
    ['another approver', { approvedBy: 'teammate' }], ['revoked', { status: 'NOT_APPROVED' }],
  ])('the committed record with %s is refused', async (_label, change) => {
    const record: any = await readTrustPolicyRecord()
    expect(() => assertActiveTrustPolicy({ ...record, ...change }, HOSTED_IDENTITY_PIN, INSIDE)).toThrow('Hosted trust policy is not active')
  })
  test('the approver allow-list is exactly the project owner and is frozen', () => {
    expect([...POLICY_APPROVERS]).toEqual(['flienschyF'])
    expect(Object.isFrozen(POLICY_APPROVERS)).toBe(true)
  })
  test('whole-second UTC parsing rejects impossible and non-canonical timestamps', () => {
    expect(parseUtcSecond('2026-11-06T13:47:30Z')).toBe(Date.parse('2026-11-06T13:47:30Z'))
    for (const bad of ['2026-02-30T00:00:00Z', '2026-11-06T13:47:30.000Z', '2026-11-06 13:47:30Z', '2026-11-06T13:47:30', '', null, 0])
      expect(parseUtcSecond(bad)).toBeNull()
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
  test('the committed record, bound to the real project, cannot authorize another project', () => withTarget(async (_d, file, digest) => {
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
    try { await applyMain(args(file, digest, ['--evidence-file', evidence]), sessionEnv, { pin, connect: async () => { throw new Error(sessionEnv.MIGRATION_DATABASE_URL) }, now: () => NOW }) }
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

// G3 (owner decision 2026-11-25): staged hosted apply with --to, the same rules as the local runners.
describe('hosted executor --to (staged apply)', () => {
  const identityRow = { role: 'vb_migrator', login: 'vb_migrator', database: 'postgres', version: 170011, schema_owner: 'vb_owner', api_role_access: false }
  /** The offline migration model plus the read-only identity row, the hosted privilege facts and the verification read. */
  function hostedFake() {
    const fake = fakeMigrationClient(); fake.state.fault = 'runtime-temp'   // hosted: vb_app inherits TEMP from PUBLIC
    const client: any = async (strings: TemplateStringsArray) => {
      if (strings.join('?').includes('server_version_num')) return [identityRow]
      throw new Error('Unmodelled hosted query')
    }
    client.reserve = async () => {
      const connection: any = await (fake.client as any).reserve()
      if (!connection.hostedFacts) {
        const unsafe = connection.unsafe
        connection.unsafe = async (text: string) => text.includes('pg_auth_members') ? expectedMemberships(policy)
          : text.includes('public_temp') ? [{ public_temp: true, app_direct_temp: false }] : unsafe(text)
        connection.hostedFacts = true
      }
      return connection
    }
    client.begin = async (fn: any) => { const tx: any = async () => structuredClone(fake.receipts); tx.unsafe = async () => []; return fn(tx) }
    client.close = async () => {}
    return { fake, client }
  }
  const run = (file: string, digest: string, client: any, extra: string[] = []) =>
    applyHosted(parseHostedApplyArgs(args(file, digest, extra)), sessionEnv, { pin, trustPolicy: approved, connect: async () => client, now: () => NOW })

  test('parses --to once, four digits only', () => {
    expect(parseHostedApplyArgs(args('t.json', 'b'.repeat(64), ['--to', '0009'])).to).toBe('0009')
    expect('to' in parseHostedApplyArgs(args('t.json', 'b'.repeat(64)))).toBe(false)
    for (const extra of [['--to'], ['--to', '9'], ['--to', '0009x'], ['--to', '0009', '--to', '0010'], ['--to', '--evidence-file', 'e.json']])
      expect(() => parseHostedApplyArgs(args('t.json', 'b'.repeat(64), extra))).toThrow(HostedApplyRefusal)
  })
  test('an id that is not in the manifest is refused before connecting', () => withTarget(async (_d, file, digest) => {
    const e = await refusal(() => applyHosted(parseHostedApplyArgs(args(file, digest, ['--to', '9999'])), sessionEnv,
      { pin, trustPolicy: approved, connect: async () => { throw new Error('connect must not be called') }, now: () => NOW }))
    expect(e.category).toBe('ARGUMENTS'); expect(e.details).toEqual(['to-not-in-manifest'])
  }))
  test('the review digest is the same with and without --to (it covers the full manifest)', () => withTarget(async (_d, file, digest) => {
    const { client } = hostedFake()
    const evidence = await run(file, digest, client, ['--to', '0009'])
    expect(evidence.reviewDigest).toBe(digest)
  }))
  test('0001 -> 0009, then the rest; the second run applies only what is pending', () => withTarget(async (_d, file, digest) => {
    const migrations = await loadMigrations(), ids = migrations.map(m => m.id), { fake, client } = hostedFake()
    const first = await run(file, digest, client, ['--to', '0009'])
    expect(first).toMatchObject({ result: 'APPLIED', historyThrough: '0009', stoppedAfter: '0009', pendingAfterStop: ids.slice(9), historyMatchesManifest: true })
    expect(first.migrationsApplied).toEqual(migrations.slice(0, 9).map(m => m.name))
    expect(fake.receipts.map(r => r.id)).toEqual(ids.slice(0, 9))
    const again = await run(file, digest, client, ['--to', '0009'])
    expect(again).toMatchObject({ result: 'NO_PENDING', migrationsApplied: [], historyThrough: '0009', stoppedAfter: '0009' })
    const rest = await run(file, digest, client)
    expect(rest).toMatchObject({ result: 'APPLIED', historyThrough: ids.at(-1), stoppedAfter: null, pendingAfterStop: [] })
    expect(rest.migrationsApplied).toEqual(migrations.slice(9).map(m => m.name))
    expect(fake.receipts.map(r => r.id)).toEqual(ids)
  }))
  test('a history already past --to is refused; nothing is applied or rolled back', () => withTarget(async (_d, file, digest) => {
    const { fake, client } = hostedFake()
    await run(file, digest, client, ['--to', '0009'])
    const before = structuredClone(fake.receipts), executed = fake.executed.length
    const e = await refusal(() => run(file, digest, client, ['--to', '0005']))
    expect(e.category).toBe('MIGRATION'); expect(e.details).toEqual(['history-past-to'])
    expect(fake.receipts).toEqual(before); expect(fake.executed.length).toBe(executed)
  }))
  test('verification accepts exactly the manifest prefix through the stop point', async () => {
    const migrations = await loadMigrations(), receipt = (m: any) => ({ id: m.id, name: m.name, sha256: m.sha256 })
    const nine = migrations.slice(0, 9).map(receipt)
    expect(historyMatchesStopPoint(migrations, nine, 9)).toBe(true)
    expect(historyMatchesStopPoint(migrations, nine, migrations.length)).toBe(false)              // a full run must see every receipt
    expect(historyMatchesStopPoint(migrations, migrations.slice(0, 10).map(receipt), 9)).toBe(false) // past the stop point
    expect(historyMatchesStopPoint(migrations, nine.map((r, i) => i === 3 ? { ...r, sha256: 'f'.repeat(64) } : r), 9)).toBe(false)
    expect(historyMatchesStopPoint(migrations, [...nine.slice(0, 8), receipt(migrations[9])], 9)).toBe(false)
  })
})
