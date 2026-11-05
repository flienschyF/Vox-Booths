// Always creates its own cluster. Never accepts an existing DATABASE_URL or private env file.
import { SQL } from 'bun'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { createServer } from 'node:net'
import { main as seed } from '../db/seed'
import { main as migrate } from '../db/migrate'
import { LocalDatabaseWriteError, recreateLocalTestDatabase } from '../db/local-write-safety'

const pgBin = process.env.VBX_PG_BIN
if (!pgBin || !existsSync(pgBin)) {
  console.error('Set VBX_PG_BIN to a local PostgreSQL 15+ bin directory; no existing server is used.')
  process.exit(1)
}
const exe = (name: string) => join(pgBin, name + (process.platform === 'win32' ? '.exe' : ''))
const run = randomBytes(6).toString('hex')
const work = mkdtempSync(join(tmpdir(), 'vbx-api-isolated-'))
const marker = join(work, '.owned-cluster')
writeFileSync(marker, run)
const data = join(work, 'data'), cluster = 'vbx_api_' + run
const password = randomBytes(32).toString('hex')
const cleanEnv: Record<string, string> = {}
for (const key of ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'WINDIR', 'ComSpec', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'HOME', 'LANG', 'LC_ALL']) {
  if (process.env[key]) cleanEnv[key] = process.env[key]!
}
cleanEnv.PGPASSFILE = join(work, 'no-existing-pgpass')
cleanEnv.PGSERVICEFILE = join(work, 'no-existing-pgservice')
cleanEnv.NO_COLOR = '1'
const checks: { name: string; passed: boolean }[] = []
let port = 0, admin: SQL | undefined, clusterAttempted = false, cleanupComplete = false
let apiSummary: { passed: number; failed: number; skipped: number; exitCode: number } | undefined
const clients: SQL[] = []
const created = new Set<string>()
let baseline: any
const insist = (condition: unknown) => { if (!condition) throw new Error('ISOLATED_ASSERTION_FAILED') }
const check = async (name: string, action: () => Promise<unknown>) => {
  try { await action(); checks.push({ name, passed: true }) }
  catch { checks.push({ name, passed: false }); throw new Error('ISOLATED_CHECK_FAILED') }
}
const command = (args: string[]) => {
  const child = Bun.spawnSync(args, { env: cleanEnv, stdout: 'pipe', stderr: 'pipe', timeout: 65000, windowsHide: true })
  if (child.exitCode !== 0) throw new Error('ISOLATED_POSTGRES_COMMAND_FAILED')
}
const ownedDirectory = () => {
  const root = realpathSync.native(tmpdir()), current = realpathSync.native(work)
  insist(current.startsWith(root + sep) && current !== root && readFileSync(marker, 'utf8') === run)
}
const url = (database: string) => {
  const result = new URL('postgresql://127.0.0.1:' + port + '/' + database)
  result.username = 'vbx_local_operator'; result.password = password
  return result.toString()
}
const open = (database: string) => {
  const sql = new SQL({ url: url(database), tls: false, max: 1, connectionTimeout: 10, idleTimeout: 1 })
  clients.push(sql); return sql
}
const environment = (database: string) => ({
  NODE_ENV: 'test', DATABASE_URL: url(database),
  VOXBAZAAR_ALLOW_LOCAL_DATABASE_WRITE: '1', VOXBAZAAR_ALLOW_LOCAL_DATABASE_RESET: '1',
})
const snapshot = async () => (await admin!.unsafe('select (select string_agg(datname, chr(44) order by datname) from pg_database) dbs, (select string_agg(rolname, chr(44) order by rolname) from pg_roles) roles'))[0]

try {
  await check('new cluster initializes with ephemeral authentication and loopback listener', async () => {
    const pwFile = join(work, 'init-auth')
    writeFileSync(pwFile, password, { mode: 0o600 })
    try { command([exe('initdb'), '-D', data, '-U', 'vbx_local_operator', '--pwfile=' + pwFile, '-A', 'scram-sha-256', '-E', 'UTF8', '--locale=C', '--no-instructions']) }
    finally { rmSync(pwFile, { force: true }) }
    port = await new Promise<number>((accept, reject) => {
      const listener = createServer()
      listener.once('error', reject)
      listener.listen(0, '127.0.0.1', () => {
        const address = listener.address()
        if (!address || typeof address === 'string') return listener.close(() => reject(new Error('NO_PORT')))
        listener.close(error => error ? reject(error) : accept(address.port))
      })
    })
    clusterAttempted = true
    command([exe('pg_ctl'), '-D', data, '-l', join(work, 'server.log'), '-w', '-t', '30', '-o', '-p ' + port + ' -c listen_addresses=127.0.0.1 -c cluster_name=' + cluster, 'start'])
  })
  admin = open('postgres')
  await check('connection proves this run cluster name, directory, address and port', async () => {
    const [identity] = await admin!.unsafe('select current_setting(\'cluster_name\') name, current_setting(\'data_directory\') directory, host(inet_server_addr()) address, inet_server_port() port')
    insist(identity.name === cluster && realpathSync.native(identity.directory).toLowerCase() === realpathSync.native(data).toLowerCase() && identity.address === '127.0.0.1' && identity.port === port)
    baseline = await snapshot()
  })
  const foreign = 'vbx_' + run + '_foreign_test'
  await admin.unsafe('create database "' + foreign + '"'); created.add(foreign)
  await admin.unsafe('comment on database "' + foreign + '" is \'isolated-owner:' + run + '\'')
  const foreignClient = open(foreign)
  await foreignClient.unsafe('create table retained_data (id int); insert into retained_data values (1)')
  await check('reset refuses an unmarked test database and preserves its data', async () => {
    let refused = false
    try { await recreateLocalTestDatabase(environment(foreign)) } catch (error) { refused = error instanceof LocalDatabaseWriteError && error.reason === 'DATABASE_NOT_OWNED' }
    insist(refused && (await foreignClient.unsafe('select count(*)::int n from retained_data'))[0].n === 1)
  })
  const target = 'vbx_' + run + '_main_test'
  // This unique name must be absent; the helper cannot adopt existing databases.
  insist((await admin.unsafe('select 1 from pg_database where datname=$1', [target])).length === 0)
  created.add(target)
  await check('guarded reset creates and marks a fresh disposable database', async () => {
    await recreateLocalTestDatabase(environment(target))
    const rows = await admin!.unsafe('select 1 from pg_db_role_setting s join pg_database d on s.setdatabase=d.oid where d.datname=$1 and s.setrole=0 and $2=any(s.setconfig)', [target, 'voxbazaar.local_disposable=on'])
    insist(rows.length === 1)
  })
  await check('local schema migration is available and idempotent', async () => {
    await migrate([], environment(target)); await migrate([], environment(target))
  })
  await check('normal local seeding retains fixture functionality and skips existing users', async () => {
    const first = await seed([], environment(target)), second = await seed([], environment(target))
    insist(first.status === 'seeded' && first.users > 0 && second.status === 'skipped')
  })
  await check('owned reset recreates schema and preserves development seed behavior', async () => {
    const result = await seed(['--reset'], environment(target))
    const probe = open(target)
    const [state] = await probe.unsafe('select (select count(*)::int from products) products, (select count(*)::int from shops) shops')
    insist(result.status === 'seeded' && state.products === 30 && state.shops === 8)
    await probe.close({ timeout: 5 })
  })
  await check('all original API end-to-end tests pass on the owned disposable target', async () => {
    const child = Bun.spawnSync([process.execPath, '--no-env-file', 'test', resolve(import.meta.dir, 'api.test.ts')], {
      cwd: resolve(import.meta.dir, '..'),
      env: { ...cleanEnv, ...environment(target), JWT_SECRET: randomBytes(32).toString('base64url'), VOXBAZAAR_ALLOW_API_DATABASE_TESTS: '1' },
      stdout: 'pipe', stderr: 'pipe', timeout: 120000, windowsHide: true,
    })
    const output = child.stdout.toString() + '\n' + child.stderr.toString()
    apiSummary = { passed: Number(output.match(/(\d+) pass\b/)?.[1] || 0), failed: Number(output.match(/(\d+) fail\b/)?.[1] || 0), skipped: Number(output.match(/(\d+) skip\b/)?.[1] || 0), exitCode: child.exitCode }
    insist(child.exitCode === 0 && apiSummary.passed === 13 && apiSummary.failed === 0 && apiSummary.skipped === 0)
  })
} catch {
  process.exitCode = 1 // No raw driver/child-process errors or credentials are printed.
} finally {
  try {
    for (const sql of clients) await sql.close({ timeout: 5 })
    if (baseline && admin) {
      // Cluster identity was proved before any resources were added. Reopen only that same URL.
      const cleanup = new SQL({ url: url('postgres'), tls: false, max: 1, connectionTimeout: 10 })
      try {
        const [identity] = await cleanup.unsafe('select current_setting(\'cluster_name\') name, current_setting(\'data_directory\') directory')
        insist(identity.name === cluster && realpathSync.native(identity.directory).toLowerCase() === realpathSync.native(data).toLowerCase())
        for (const database of created) await cleanup.unsafe('drop database if exists "' + database + '" with (force)')
        const [after] = await cleanup.unsafe('select (select string_agg(datname, chr(44) order by datname) from pg_database) dbs, (select string_agg(rolname, chr(44) order by rolname) from pg_roles) roles')
        insist(JSON.stringify(after) === JSON.stringify(baseline))
        checks.push({ name: 'database and role inventories return to their original snapshot', passed: true })
      } finally { await cleanup.close({ timeout: 5 }) }
    }
    ownedDirectory()
    if (clusterAttempted) command([exe('pg_ctl'), '-D', data, '-m', 'fast', '-w', '-t', '30', 'stop'])
    insist(!existsSync(join(data, 'postmaster.pid')))
    ownedDirectory()
    rmSync(work, { recursive: true }) // Exact, fresh, marker-proven directory under the OS temp root.
    cleanupComplete = true
    checks.push({ name: 'owned cluster stopped and its marked temporary directory removed', passed: true })
  } catch {
    process.exitCode = 1
    checks.push({ name: 'isolated cleanup completed', passed: false })
  }
}
console.log(JSON.stringify({ suite: 'isolated-api-production-hardening', checks, api: apiSummary, cleanupComplete, credentialsIncluded: false }))
