import { describe, expect, test, spyOn } from 'bun:test'
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadDatabaseConfig } from '../src/lib/database-config'
import { databaseOptions } from '../src/lib/database-client'
import { assertLocalDatabaseWrite, rejectReset } from '../db/safety'
import { digest, loadMigrations, pendingMigrations, executeMigrations } from '../db/migration-plan'
import { main as migrationMain } from '../db/migrate'
import { main as seedMain } from '../db/seed'
import { prepareSeedAccounts } from '../db/seed-accounts'
import { migrationDriver } from '../db/migration-driver'
import { assertPrivateCredentialsFile } from '../db/credentials-file'
import { fakeMigrationClient } from './helpers/migration-client'

// All URLs are synthetic. No SQL client is constructed or queried in these tests.
const deployed = { NODE_ENV:'staging', DATABASE_URL:'postgres://vb_app:synthetic@db.example.test/postgres' }
const local = { NODE_ENV:'test', DATABASE_URL:'postgres://vb_app:synthetic@127.0.0.1:5432/vb_disposable_42',
  DATABASE_SCHEMA:'voxbazaar', DISPOSABLE_DATABASE_NAME:'vb_disposable_42', LOCAL_DATABASE_WRITE_APPROVAL:'seed:vb_disposable_42' }

describe('private PostgreSQL connection configuration', () => {
  test('explicit local defaults preserve legacy local URL/public schema and a small pool', () => {
    expect(loadDatabaseConfig({NODE_ENV:'development'})).toMatchObject({schema:'public',max:4,tls:'disable',mode:'direct'})
  })
  test.each(['production','staging','preview',undefined])('%s cannot fall back to local PostgreSQL', nodeEnv => {
    expect(() => loadDatabaseConfig({NODE_ENV:nodeEnv})).toThrow('DATABASE_URL is required')
  })
  test('deployed runtime uses private schema, dedicated role and verified TLS', () => {
    expect(loadDatabaseConfig(deployed)).toMatchObject({schema:'voxbazaar',tls:'verify-full',max:4})
    expect(databaseOptions(loadDatabaseConfig(deployed))).toMatchObject({tls:'verify-full',connection:{search_path:'pg_catalog,voxbazaar'}})
  })
  test('Session Pooler custom-role usernames are supported without transaction pooling', () => {
    expect(loadDatabaseConfig({...deployed,DATABASE_CONNECTION_MODE:'session',
      DATABASE_URL:'postgres://vb_app.synthetic:fixture@aws-0-us-east-2.pooler.supabase.com:5432/postgres'}).mode).toBe('session')
  })
  test.each([
    {DATABASE_CONNECTION_MODE:'transaction'}, {DATABASE_URL:'postgres://vb_app:synthetic@db.example.test:6543/postgres'},
    {DATABASE_SSL_MODE:'disable'}, {DATABASE_SSL_MODE:'require'}, {DATABASE_SCHEMA:'public'},
    {DATABASE_SCHEMA:'voxbazaar;set role postgres'}, {DATABASE_URL:'postgres://postgres:synthetic@db.example.test/postgres'},
    {DATABASE_URL:'postgres://vb_migrator:synthetic@db.example.test/postgres'}, {DATABASE_POOL_MAX:'0'}, {DATABASE_POOL_MAX:'21'},
    {DATABASE_POOL_MAX:'4.5'}, {DATABASE_IDLE_TIMEOUT_SECONDS:'0'}, {DATABASE_CONNECT_TIMEOUT_SECONDS:'61'},
  ])('unsafe deployed options fail closed: %p', extra => {
    expect(() => loadDatabaseConfig({...deployed,...extra})).toThrow('Unsafe database configuration')
  })
  test.each(['?options=-c%20role=postgres','?search_path=public','?host=localhost','?sslmode=disable','?sslmode=verify-full&sslmode=disable'])('URL override %s is refused', suffix => {
    expect(() => loadDatabaseConfig({...deployed,DATABASE_URL:deployed.DATABASE_URL+suffix})).toThrow()
  })
  test('remote targets require TLS even under NODE_ENV=test', () => {
    expect(() => loadDatabaseConfig({...deployed,NODE_ENV:'test',DATABASE_SSL_MODE:'disable'})).toThrow()
  })
  test('custom CA cannot disable verification', () => {
    const options = databaseOptions(loadDatabaseConfig({...deployed,DATABASE_SSL_CA_FILE:'synthetic-ca.pem'}))
    expect(options.tls).toMatchObject({rejectUnauthorized:true,serverName:'db.example.test'})
  })
  test('migration credentials are separate, mandatory and never fall back to runtime credentials', () => {
    expect(() => loadDatabaseConfig(local,'migration')).toThrow('MIGRATION_DATABASE_URL')
    expect(() => loadDatabaseConfig({...deployed,MIGRATION_DATABASE_URL:deployed.DATABASE_URL},'migration')).toThrow('vb_migrator')
    expect(loadDatabaseConfig({...deployed,MIGRATION_DATABASE_URL:'postgres://vb_migrator:synthetic@db.example.test/postgres'},'migration')).toMatchObject({max:1,schema:'voxbazaar'})
  })
  test('connection validation errors never reveal URL credentials', () => {
    try { loadDatabaseConfig({...deployed,DATABASE_URL:'postgres://postgres:DO_NOT_ECHO_THIS@db.example.test/postgres'}) }
    catch(e:any) { expect(e.message).not.toContain('DO_NOT_ECHO_THIS'); expect(e.message).not.toContain('db.example.test') }
  })
})

describe('seed/integration guards before any database import', () => {
  test('exact reviewed loopback target and action approval are required', () => {
    expect(assertLocalDatabaseWrite(local,'seed')).toEqual({database:'vb_disposable_42'})
    expect(() => assertLocalDatabaseWrite(local,'integration')).toThrow('approval'.toUpperCase())
    expect(assertLocalDatabaseWrite({...local,LOCAL_DATABASE_WRITE_APPROVAL:'integration:vb_disposable_42'},'integration')).toEqual({database:'vb_disposable_42'})
  })
  test.each([
    {NODE_ENV:'production'}, {NODE_ENV:'staging'}, {NODE_ENV:undefined},
    {DATABASE_URL:'postgres://vb_app:synthetic@db.example.test/my_test_database'},
    {DATABASE_URL:'postgres://vb_app:synthetic@localhost.evil.test/vb_disposable_42'},
    {DATABASE_URL:'postgres://vb_app:synthetic@localhost:6543/vb_disposable_42'},
    {DATABASE_URL:local.DATABASE_URL+'?sslmode=disable'}, {DISPOSABLE_DATABASE_NAME:'different'},
    {LOCAL_DATABASE_WRITE_APPROVAL:'true'}, {DATABASE_SCHEMA:'public'}, {STRIPE_SECRET_KEY:'synthetic-disabled'},
    {RESEND_API_KEY:'synthetic-disabled'}, {S3_BUCKET:'synthetic-disabled'},
  ])('unsafe write configuration is refused: %p', extra => {
    expect(() => assertLocalDatabaseWrite({...local,...extra},'seed')).toThrow()
  })
  test('database-name test substrings confer no approval', () => {
    expect(() => assertLocalDatabaseWrite({...local,DATABASE_URL:'postgres://u:p@remote.example.test/production_test'},'seed')).toThrow()
    expect(() => assertLocalDatabaseWrite({...local,DISPOSABLE_DATABASE_NAME:undefined},'seed')).toThrow()
  })
  test.each(['--reset','--drop','--truncate'])('%s is permanently disabled', flag => expect(() => rejectReset([flag])).toThrow('resets are disabled'))
  test('remote seed and reset commands fail before client import', async () => {
    await expect(seedMain(['--reset'],local)).rejects.toThrow('resets are disabled')
    await expect(seedMain(['--apply'],deployed)).rejects.toThrow()
    await expect(seedMain(['--apply'],local)).rejects.toThrow('credentials-file')
  })
  test('synthetic accounts use independent random passwords and preserve catalog owner IDs', () => {
    const first = prepareSeedAccounts(), second = prepareSeedAccounts()
    for (const name of ['usr_buyer_a','usr_buyer_b','usr_support','usr_moderator','usr_super_admin']) expect(first.some(u=>u.id===name)).toBe(true)
    expect(first.filter(u=>u.role==='seller').length).toBeGreaterThanOrEqual(2)
    expect(new Set(first.map(u=>u.password)).size).toBe(first.length)
    for (const u of first) {
      expect(u.email.endsWith('@example.test')).toBe(true)
      expect(u.password.length).toBeGreaterThanOrEqual(32)
      expect(second.find(v=>v.id===u.id)!.password).not.toBe(u.password)
    }
  })
})

describe('offline migration plan/checksum and schema compatibility', () => {
  test('exactly the four ordered manifests are loaded; original proposal/legacy SQL cannot be discovered', async () => {
    const migrations=await loadMigrations()
    expect(migrations.map(m=>m.id)).toEqual(['0001','0002','0003','0004'])
    expect(migrations.every(m=>m.name.startsWith(m.id+'_'))).toBe(true)
    expect(migrations.every(m=>!m.sql.includes('public.'))).toBe(true)
    expect(migrations[0]!.sql.match(/CREATE TABLE voxbazaar\./g)).toHaveLength(15)
    expect(migrations[1]!.sql.match(/CREATE TABLE voxbazaar\./g)).toHaveLength(2)
  })
  test('baseline/payment definitions match their preserved sources after explicit namespace/transaction adaptation', async () => {
    const migrations=await loadMigrations()
    const schema=await readFile(new URL('../db/schema.sql',import.meta.url),'utf8')
    const expected=schema.replace(/\r\n/g,'\n').replace(/^--.*\n/gm,'').trim()
      .replace(/create table if not exists (\w+)/gi,'CREATE TABLE voxbazaar.$1').replace(/references (\w+)\(/gi,'REFERENCES voxbazaar.$1(')
      .replace(/create index if not exists (\w+) on (\w+)/gi,'CREATE INDEX $1 ON voxbazaar.$2')
    expect(migrations[0]!.sql.split('\n').slice(1).join('\n').trim()).toBe(expected)
    const old=await readFile(new URL('../db/migrations/20261102_payment_safety.sql',import.meta.url),'utf8')
    expect(migrations[1]!.sql.trim()).toBe(old.replace(/\r\n/g,'\n').replace(/^--.*\n/gm,'')
      .replace(/^BEGIN;\n|^SET LOCAL lock_timeout = '5s';\n|^COMMIT;\n?/gm,'').replace(/public\./g,'voxbazaar.').trim())
  })
  test('unknown/gapped/changed database receipts prevent execution', async () => {
    const m=await loadMigrations()
    expect(pendingMigrations(m,[])).toHaveLength(4)
    expect(pendingMigrations(m,m)).toEqual([])
    expect(()=>pendingMigrations(m,[{...m[0]!,sha256:'f'.repeat(64)}])).toThrow('checksum')
    expect(()=>pendingMigrations(m,[m[1]!])).toThrow('ordered prefix')
    expect(()=>pendingMigrations(m,[...m,m[0]!])).toThrow('unknown')
  })
  test('changed disk SQL fails its committed checksum before any SQL adapter is used', async () => {
    const dir=await mkdtemp(join(tmpdir(),'vb-offline-migrations-'))
    try {
      const name='0001_fixture.sql'
      await writeFile(join(dir,'manifest.json'),JSON.stringify([{id:'0001',name,sha256:digest('SELECT 1;\n')}]))
      await writeFile(join(dir,name),'SELECT 2;\n')
      await expect(loadMigrations(pathToFileURL(dir+sep))).rejects.toThrow('checksum')
      await writeFile(join(dir,name),'SELECT 1;\n')
      expect(await loadMigrations(pathToFileURL(dir+sep))).toHaveLength(1)
      await writeFile(join(dir,'0002_unreviewed.sql'),'SELECT 2;')
      await expect(loadMigrations(pathToFileURL(dir+sep))).rejects.toThrow('manifest')
    } finally { await rm(dir,{recursive:true}) }
  })
  test('runtime permissions protect receipts, immutable transfer fields and append-only audit/refunds', async () => {
    const sql=(await loadMigrations())[3]!.sql
    expect(sql).toContain('GRANT UPDATE (outcome) ON voxbazaar.stripe_webhook_events')
    expect(sql).toContain('GRANT UPDATE (state, attempt_count, lease_expires_at')
    expect(sql).not.toMatch(/GRANT\s+(?:ALL|TRUNCATE)/i)
    expect(sql).not.toMatch(/GRANT UPDATE[^;]*ON voxbazaar\.(?:audit_log|refunds|schema_migrations)/i)
    expect(sql).not.toContain('ENABLE ROW LEVEL SECURITY')
    expect(sql).toContain('REVOKE ALL ON SCHEMA voxbazaar FROM PUBLIC')
  })
  test('dry-run remains offline even with invalid/missing credentials', async () => {
    await expect(migrationMain(['--dry-run'],{DATABASE_URL:'not-a-URL'})).resolves.toBeUndefined()
    await expect(seedMain(['--dry-run'],deployed)).resolves.toBeUndefined()
    await expect(migrationMain(['--apply'],deployed)).rejects.toThrow('confirmation')
  })
})

describe('migration transactions against a fake driver (not PostgreSQL)', () => {
  test('one reserved session holds the advisory lock, with atomic SQL/history and safe reruns', async () => {
    const fake=fakeMigrationClient(), migrations=await loadMigrations()
    expect(await executeMigrations(migrationDriver(fake.client),migrations)).toHaveLength(4)
    expect(fake.receipts).toHaveLength(4)
    expect(fake.state.released).toBe(true);expect(fake.state.locked).toBe(false)
    const first=fake.executed.length
    await executeMigrations(migrationDriver(fake.client),migrations)
    expect(fake.executed).toHaveLength(first)
    expect(fake.events.indexOf('lock')).toBeLessThan(fake.events.indexOf('begin'))
    expect(fake.events.indexOf('unlock')).toBeGreaterThan(fake.events.lastIndexOf('commit',fake.events.indexOf('unlock')))
  })
  test('a failed migration rolls back its receipt; safe retry starts at the failed version', async () => {
    const fake=fakeMigrationClient(),migrations=await loadMigrations()
    fake.state.failId='0003'
    await expect(executeMigrations(migrationDriver(fake.client),migrations)).rejects.toThrow('Injected')
    expect(fake.receipts.map(r=>r.id)).toEqual(['0001','0002'])
    expect(fake.events).toContain('rollback');expect(fake.state.locked).toBe(false)
    fake.state.failId=''
    expect(await executeMigrations(migrationDriver(fake.client),migrations)).toHaveLength(2)
  })
  test('checksum mismatch in history stops further migration SQL', async () => {
    const fake=fakeMigrationClient(),migrations=await loadMigrations()
    fake.receipts.push({...migrations[0]!,sha256:'a'.repeat(64)})
    await expect(executeMigrations(migrationDriver(fake.client),migrations)).rejects.toThrow('checksum')
    expect(fake.executed).toEqual([]);expect(fake.state.released).toBe(true)
  })
  test('a competing lock holder prevents all initialization/history writes', async () => {
    const fake=fakeMigrationClient();fake.state.locked=true
    await expect(executeMigrations(migrationDriver(fake.client),await loadMigrations())).rejects.toThrow('advisory lock')
    expect(fake.events).toEqual(['lock','release']);expect(fake.executed).toEqual([])
  })
  test.each(['elevated-login','runtime-temp','runtime-schema-create','runtime-other-create','runtime-membership','legacy-public','unversioned-private'])('%s fails bootstrap preflight', async fault => {
    const fake=fakeMigrationClient();fake.state.fault=fault
    await expect(executeMigrations(migrationDriver(fake.client),await loadMigrations())).rejects.toThrow()
    expect(fake.executed).toEqual([]);expect(fake.state.released).toBe(true)
  })
})

test('credential export rejects all Git checkout paths and never creates a file', async () => {
  await expect(assertPrivateCredentialsFile(join(process.cwd(),'credentials-never-written.json'))).rejects.toThrow('Git checkout')
  await expect(assertPrivateCredentialsFile('relative-credentials.json')).rejects.toThrow('absolute')
  await expect(assertPrivateCredentialsFile(join(tmpdir(),'credentials-never-written.json'))).resolves.toBeUndefined()
})

test('an unlock error discards the reserved session instead of returning a held lock', async () => {
 const fake=fakeMigrationClient();fake.state.fault='unlock-failure'
 await expect(executeMigrations(migrationDriver(fake.client),await loadMigrations())).rejects.toThrow('session unlock failed')
 expect(fake.state.locked).toBe(false);expect(fake.events).toContain('discard')
})

test('remote development databases also require a private schema and vb_app runtime identity', () => {
 expect(loadDatabaseConfig({...deployed,NODE_ENV:'development'}).schema).toBe('voxbazaar')
 expect(() => loadDatabaseConfig({...deployed,NODE_ENV:'development',DATABASE_SCHEMA:'public'})).toThrow()
 expect(() => loadDatabaseConfig({...deployed,NODE_ENV:'development',DATABASE_URL:'postgres://postgres:synthetic@db.example.test/postgres'})).toThrow('vb_app')
})


describe('review blockers: migration-history ACL reconciliation (offline model)', () => {
  function expectReadOnlyHistory(fake: ReturnType<typeof fakeMigrationClient>) {
    expect([...fake.historyAcl.app]).toEqual(['SELECT'])
    expect([...fake.historyAcl.public]).toEqual([])
    expect(fake.historyCan('SELECT')).toBe(true)
    for (const privilege of ['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','DROP','ALTER'])
      expect(fake.historyCan(privilege)).toBe(false)
    expect(fake.state.historyOwner).toBe('vb_owner')
  }
  test('fresh initialization grants only the readiness SELECT and is idempotent', async () => {
    const fake = fakeMigrationClient()
    await migrationDriver(fake.client).locked(async db => {
      await db.initialize()
      expectReadOnlyHistory(fake)
      await db.initialize()
      expectReadOnlyHistory(fake)
    })
    expect(fake.receipts).toEqual([])
    expect(fake.executed).toEqual([])
  })
  test('a fully applied no-op rerun preserves runtime SELECT without reapplying 0004', async () => {
    const fake = fakeMigrationClient(), migrations = await loadMigrations()
    await executeMigrations(migrationDriver(fake.client), migrations)
    expectReadOnlyHistory(fake)
    const count = fake.executed.length
    expect(await executeMigrations(migrationDriver(fake.client), migrations)).toEqual([])
    expectReadOnlyHistory(fake)
    expect(fake.executed).toHaveLength(count)
  })
  test('an applied-checksum failure leaves the approved read-only history ACL intact', async () => {
    const fake = fakeMigrationClient(), migrations = await loadMigrations()
    await executeMigrations(migrationDriver(fake.client), migrations)
    fake.receipts[0]!.sha256 = '0'.repeat(64)
    const count = fake.executed.length
    await expect(executeMigrations(migrationDriver(fake.client), migrations)).rejects.toThrow('checksum')
    expectReadOnlyHistory(fake)
    expect(fake.executed).toHaveLength(count)
  })
  test('partial apply, failure and retry retain the same history permission', async () => {
    const fake = fakeMigrationClient(), migrations = await loadMigrations()
    fake.state.failId = '0003'
    await expect(executeMigrations(migrationDriver(fake.client), migrations)).rejects.toThrow('Injected')
    expect(fake.receipts.map(r => r.id)).toEqual(['0001','0002'])
    expectReadOnlyHistory(fake)
    fake.state.failId = ''
    await executeMigrations(migrationDriver(fake.client), migrations)
    expectReadOnlyHistory(fake)
  })
  test('initialization removes unwanted table grants without broadening readiness access', async () => {
    const fake = fakeMigrationClient()
    fake.state.historyCreated = true
    for (const privilege of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) {
      fake.historyAcl.app.add(privilege)
      fake.historyAcl.public.add(privilege)
    }
    await migrationDriver(fake.client).locked(db => db.initialize())
    expectReadOnlyHistory(fake)
  })
  test('ACL reconciliation rolls back atomically if restoring SELECT fails', async () => {
    const fake = fakeMigrationClient()
    fake.state.historyCreated = true
    fake.historyAcl.app.add('SELECT')
    fake.state.fault = 'history-grant-failure'
    await expect(migrationDriver(fake.client).locked(db => db.initialize())).rejects.toThrow('Injected history grant failure')
    expectReadOnlyHistory(fake)
    expect(fake.events).toContain('rollback')
  })
  test('a history table owned by the runtime is refused instead of trusting its DROP rights', async () => {
    const fake = fakeMigrationClient()
    fake.state.historyCreated = true
    fake.state.historyOwner = 'vb_app'
    expect(fake.historyCan('DROP')).toBe(true)
    await expect(migrationDriver(fake.client).locked(db => db.initialize())).rejects.toThrow('owned by vb_owner')
    expect(fake.receipts).toEqual([])
    expect(fake.executed).toEqual([])
    expect(fake.state.released).toBe(true)
  })
})

describe('review blockers: non-superuser bootstrap authority (source-level model)', () => {
  // This validates the critical authority transitions, not PostgreSQL syntax/execution.
  function checkAuthority(sql: string) {
    const code = sql.replace(/--[^\n]*/g, '')
    const tokens = [...code.matchAll(/GRANT vb_owner TO CURRENT_USER;|SET LOCAL ROLE vb_owner;|RESET ROLE;|REVOKE vb_owner FROM CURRENT_USER;|REVOKE ALL ON SCHEMA voxbazaar FROM (?:PUBLIC|%I)/g)].map(m => m[0])
    let member = false, current = 'operator', aclOperations = 0
    for (const token of tokens) {
      if (token === 'GRANT vb_owner TO CURRENT_USER;') member = true
      else if (token === 'SET LOCAL ROLE vb_owner;') {
        if (!member) throw new Error('No authority to assume schema owner')
        current = 'vb_owner'
      } else if (token.startsWith('REVOKE ALL ON SCHEMA')) {
        if (current !== 'vb_owner' || !member) throw new Error('Schema ACL operation lacks owner authority')
        aclOperations++
      } else if (token === 'RESET ROLE;') current = 'operator'
      else {
        if (current !== 'operator' || !member) throw new Error('Temporary membership revoked under the wrong identity')
        member = false
      }
    }
    if (member || current !== 'operator' || aclOperations !== 2) throw new Error('Bootstrap authority was not fully restored')
  }
  const bootstrap = () => readFile(new URL('../db/bootstrap/roles.sql', import.meta.url), 'utf8')
  test('PUBLIC and Supabase schema ACLs run as owner before temporary membership is released', async () => {
    const sql = await bootstrap()
    expect(() => checkAuthority(sql)).not.toThrow()
    const code = sql.replace(/--[^\n]*/g, '')
    const restored = code.indexOf('RESET ROLE;'), released = code.indexOf('REVOKE vb_owner FROM CURRENT_USER;')
    expect(code.indexOf('CREATE SCHEMA voxbazaar AUTHORIZATION vb_owner;')).toBeLessThan(code.indexOf('SET LOCAL ROLE vb_owner;'))
    expect(restored).toBeLessThan(released)
    expect(released).toBeLessThan(code.indexOf('ALTER ROLE vb_app'))
    expect(code).toContain('GRANT vb_owner TO vb_migrator;')
    expect(code).not.toMatch(/GRANT vb_owner TO vb_app|GRANT vb_migrator TO vb_app/)
    expect(code).not.toMatch(/REVOKE[^;]*ON DATABASE|REVOKE[^;]*ON SCHEMA public/i)
    expect(sql).toContain('non-superuser operator')
    expect(sql).toContain('ADMIN/SET')
  })
  test('the authority model rejects the original early release and an omitted identity reset', async () => {
    const sql = await bootstrap()
    const earlyRelease = sql.replace('SET LOCAL ROLE vb_owner;', 'REVOKE vb_owner FROM CURRENT_USER;\nSET LOCAL ROLE vb_owner;')
    expect(() => checkAuthority(earlyRelease)).toThrow('No authority')
    expect(() => checkAuthority(sql.replace('RESET ROLE;', ''))).toThrow('wrong identity')
  })
})

describe('review blockers: credential path filesystem failures', () => {
  const candidate = join(tmpdir(), 'vb-private-credential-probe', 'never-written.json')
  const probeIo = (lookup: (path: string) => Promise<void>) => ({
    realpath: async (_path: string) => dirname(candidate),
    access: lookup,
  })
  test('only absent .git markers are ignored through the filesystem root', async () => {
    const visited: string[] = []
    await assertPrivateCredentialsFile(candidate, probeIo(async path => {
      visited.push(path)
      throw { code: 'ENOENT' }
    }))
    expect(visited.length).toBeGreaterThan(1)
    expect(visited.every(path => path.endsWith('.git'))).toBe(true)
  })
  test.each(['EACCES','EPERM','EIO','ENOTDIR','ELOOP','UNKNOWN'])('%s lookup failures reject export without echoing filesystem details', async code => {
    const io = probeIo(async () => { throw Object.assign(new Error('SENSITIVE_FIXTURE_DETAIL'), { code }) })
    let caught: unknown
    try { await assertPrivateCredentialsFile(candidate, io) } catch (error) { caught = error }
    expect(caught).toBeInstanceOf(Error)
    expect((caught as Error).message).toContain('Cannot establish credential path safety')
    expect((caught as Error).message).not.toContain('SENSITIVE_FIXTURE_DETAIL')
    expect((caught as Error).message).not.toContain(candidate)
  })
  test('errors with no recognized code also fail closed and never reach a credential writer or logger', async () => {
    const loggers = [spyOn(console, 'error'), spyOn(console, 'warn'), spyOn(console, 'log')]
    let written = false
    try {
      await expect((async () => {
        await assertPrivateCredentialsFile(candidate, probeIo(async () => { throw new Error('SENSITIVE_FIXTURE_DETAIL') }))
        written = true
      })()).rejects.toThrow('Cannot establish credential path safety')
      expect(written).toBe(false)
      for (const logger of loggers) expect(logger).not.toHaveBeenCalled()
    } finally { for (const logger of loggers) logger.mockRestore() }
  })
  test('parent resolution errors fail before marker lookup', async () => {
    let lookedUp = false
    await expect(assertPrivateCredentialsFile(candidate, {
      realpath: async () => { throw Object.assign(new Error('SENSITIVE_FIXTURE_DETAIL'), { code: 'EACCES' }) },
      access: async () => { lookedUp = true },
    })).rejects.toThrow('Cannot establish credential path safety')
    expect(lookedUp).toBe(false)
  })
  test.each(['clone','worktree'])('real %s .git markers are rejected', async kind => {
    const dir = await mkdtemp(join(tmpdir(), 'vb-credential-path-'))
    try {
      if (kind === 'clone') await mkdir(join(dir, '.git'))
      else await writeFile(join(dir, '.git'), 'gitdir: synthetic-git-directory\n')
      await expect(assertPrivateCredentialsFile(join(dir, 'never-written.json'))).rejects.toThrow('Git checkout')
    } finally { await rm(dir, { recursive: true }) }
  })
  test('a missing parent directory is rejected instead of treated as an untracked location', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vb-credential-path-'))
    try {
      await expect(assertPrivateCredentialsFile(join(dir, 'absent-parent', 'never-written.json'))).rejects.toThrow('Cannot establish credential path safety')
    } finally { await rm(dir, { recursive: true }) }
  })
})
