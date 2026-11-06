import { parseDatabaseUrl, type DatabaseEnvironment } from '../src/lib/database-config'
import { readFileSync, realpathSync, lstatSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { dirname, join, isAbsolute, basename } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import release from './pg17-release.json'

export const POSTGRES17_BIN = join(homedir(),'AppData','Local','VoxBazaar','tools','postgresql-'+release.packageVersion,'pgsql','bin')
Object.freeze(release.files)
export const POSTGRES17_RELEASE = Object.freeze(release)
export type LocalWriteAction = 'seed' | 'integration' | 'migration'
export interface Pg17Probe {
  hash(path: string): string
  read(path: string): string
  canonical(path: string): string
  absentGit(path: string): void
  command(executable: string, args: string[]): string
}
const refused = (): never => { throw new Error('Disposable PostgreSQL verification failed; no writes authorized. Review private enrollment and native identity evidence.') }
const nativeProbe: Pg17Probe = {
  hash: p => credentialDigest(readFileSync(p)),
  read: p => readFileSync(p, 'utf8'),
  canonical: p => realpathSync(p),
  absentGit(p) {
    try { lstatSync(p) } catch (e: any) { if (e?.code === 'ENOENT') return; throw e }
    refused()
  },
  command(executable, args) {
    if (process.platform !== 'win32') return refused()
    return execFileSync(executable, args, { encoding: 'utf8', timeout: 10000, windowsHide: true,
      env: { ...process.env, LC_ALL: 'C', LANG: 'C' }, stdio: ['ignore','pipe','pipe'] })
  },
}
export interface Pg17Target {
  postgresMajor: 17; database: string; host: '::1'; port: 55432; role: 'vb_app' | 'vb_migrator'
  systemIdentifier: string; dataDirectory: string; pid: number; startTime: number
}
export const credentialDigest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')

/**
 * Windows-native disposable targets only. A URL, opt-in, or port alone grants no authority.
 * Enrollment and data marker must be independently provisioned in a private temp directory.
 * Local administrators controlling binaries/data/evidence remain trusted; this is not a sandbox
 * against a malicious OS administrator. SQL identity must ALSO be checked before any write.
 */
export function assertPg17DatabaseWrite(e: DatabaseEnvironment, action: LocalWriteAction, io: Pg17Probe = nativeProbe): Pg17Target {
  try {
    if (e.NODE_ENV !== 'test' || e.LOCAL_DISPOSABLE_TEST !== 'true') return refused()
    const setting = action === 'migration' ? 'MIGRATION_DATABASE_URL' : 'DATABASE_URL'
    if (!e[setting]) return refused()
    const url = parseDatabaseUrl(e[setting]!)
    if (url.hostname !== '[::1]' || url.port !== '55432' || url.search || !url.password) return refused()
    if (e.DATABASE_SCHEMA !== 'voxbazaar' || (e.DATABASE_CONNECTION_MODE && e.DATABASE_CONNECTION_MODE !== 'direct')) return refused()
    if (['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','RESEND_API_KEY','S3_BUCKET','S3_ACCESS_KEY_ID','S3_SECRET_ACCESS_KEY'].some(k => e[k])) return refused()
    const file = e.DISPOSABLE_DATABASE_EVIDENCE
    if (!file || !isAbsolute(file) || basename(file) !== 'evidence.json') return refused()
    const canonical = (p: string) => io.canonical(p).replace(/\\/g, '/').toLowerCase()
    const record = JSON.parse(io.read(file))
    if (record.format !== 'voxbazaar-disposable-pg17-v1' || record.postgresMajor !== 17 || record.binaryArchiveSha256 !== release.archiveSha256 || !/^[a-f0-9]{32}$/.test(record.run) ||
        !/^[0-9]{16,20}$/.test(record.systemIdentifier) || record.host !== '::1' || record.port !== 55432) return refused()
    const root = dirname(file)
    if (canonical(dirname(root)) !== canonical(tmpdir()) || basename(root) !== 'voxbazaar-pg17-native-' + record.run ||
        canonical(root) !== canonical(tmpdir()) + '/' + basename(root).toLowerCase() ||
        canonical(file) !== canonical(root) + '/evidence.json' ||
        canonical(record.dataDirectory) !== canonical(root) + '/cluster') return refused()
    for (let parent = root;; parent = dirname(parent)) {
      io.absentGit(join(parent,'.git'))
      if (dirname(parent) === parent) break
    }
    const marker = JSON.parse(io.read(join(record.dataDirectory,'voxbazaar-disposable.json')))
    if (marker.run !== record.run || marker.systemIdentifier !== record.systemIdentifier ||
        marker.enrollmentSha256 !== credentialDigest(io.read(file))) return refused()
    const database = decodeURIComponent(url.pathname.slice(1))
    if (database !== 'vb_pg17_disposable_' + record.run.slice(0,12) || database !== record.database ||
        e.DISPOSABLE_DATABASE_NAME !== database || e.LOCAL_DATABASE_WRITE_APPROVAL !== action + ':' + database) return refused()
    const role = action === 'migration' ? 'vb_migrator' : 'vb_app'
    if (decodeURIComponent(url.username) !== role ||
        credentialDigest(decodeURIComponent(url.password)) !== record.credentialHashes?.[role]) return refused()
    const pidFile = io.read(join(record.dataDirectory,'postmaster.pid')).split(/\r?\n/)
    const pid = Number(pidFile[0]), startTime = Number(pidFile[2])
    if (!Number.isSafeInteger(pid) || pid <= 0 || !Number.isSafeInteger(startTime) || startTime <= 0 ||
        Number(pidFile[3]) !== 55432 || canonical(pidFile[1]!) !== canonical(record.dataDirectory)) return refused()
    // Pin every executable and adjacent DLL to bytes extracted from the publisher-verified archive.
    // Environment/profile flags never select an arbitrary executable directory or major version.
    const canonicalBin = canonical(POSTGRES17_BIN)
    for (const [file, expectedHash] of Object.entries(release.files)) {
      const executable = join(POSTGRES17_BIN,file)
      if (canonical(executable) !== canonicalBin + '/' + file.toLowerCase() || io.hash(executable) !== expectedHash) return refused()
    }
    const metadata = io.command(join(POSTGRES17_BIN,'pg_controldata.exe'),['-D',record.dataDirectory])
    if (metadata.match(/Database system identifier:\s*(\d+)/)?.[1] !== record.systemIdentifier ||
        !/Database cluster state:\s*in production/.test(metadata)) return refused()
    const version = io.command(join(POSTGRES17_BIN,'postgres.exe'),['--version'])
    if (version.trim() !== 'postgres (PostgreSQL) ' + release.postgresVersion) return refused()
    for (const [key,expected] of [['port','55432'],['listen_addresses','::1']]) {
      if (io.command(join(POSTGRES17_BIN,'postgres.exe'),['-D',record.dataDirectory,'-C',key!]).trim() !== expected) return refused()
    }
    const processInfo = JSON.parse(io.command('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      'Get-CimInstance Win32_Process -Filter "ProcessId = ' + pid + '" | Select-Object ProcessId,ExecutablePath,CommandLine | ConvertTo-Json -Compress']))
    const commandData = processInfo.CommandLine?.match(/(?:^|\s)-D\s+(?:"([^"]+)"|(\S+))/)
    if (processInfo.ProcessId !== pid || canonical(processInfo.ExecutablePath) !== canonical(join(POSTGRES17_BIN,'postgres.exe')) ||
        !commandData || canonical(commandData[1] || commandData[2]) !== canonical(record.dataDirectory)) return refused()
    const listeners = io.command('netstat.exe',['-ano']).split(/\r?\n/).map(l => l.trim().split(/\s+/))
      .filter(parts => parts[0] === 'TCP' && parts[3] === 'LISTENING' && Number(parts[4]) === pid)
    if (listeners.length !== 1 || listeners[0]![1] !== '[::1]:55432') return refused()
    return {postgresMajor:17,database,host:'::1',port:55432,role,systemIdentifier:record.systemIdentifier,
      dataDirectory:record.dataDirectory,pid,startTime}
  } catch { return refused() } // Native/FS errors must not expose credentials, commands or private contents.
}

/** Read-only SQL probe before writes; no extra catalog privileges are granted to vb_app. */
export async function verifyPg17Connection(client: { unsafe(query: string): PromiseLike<any> }, target: Pg17Target) {
  try {
    if (target.postgresMajor !== 17) return refused()
    const rows = await client.unsafe("select current_user as role, session_user as login, current_database() as database, inet_server_addr()::text as host, inet_server_port() as port, current_setting('server_version_num')::int as version, extract(epoch from pg_postmaster_start_time())::bigint::text as started")
    const row = rows[0]
    if (rows.length !== 1 || row.role !== target.role || row.login !== target.role || row.database !== target.database ||
        !['::1','::1/128'].includes(row.host) || row.port !== target.port || !Number.isSafeInteger(row.version) || !/^[0-9]+$/.test(String(row.started)) || row.version < 170000 || row.version >= 180000 ||
        Math.abs(Number(row.started) - target.startTime) > 2) return refused()
  } catch { return refused() }
}
export function rejectReset(args: string[]) {
  if (args.some(a => /reset|drop|truncate/i.test(a))) throw new Error('Database resets are disabled. Provision a new, separately approved disposable database instead.')
}
