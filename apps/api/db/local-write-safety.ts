// Local legacy-schema tooling only. This module never imports runtime env/db/auth.
import type { SQL } from 'bun'
import { isExplicitLocalMode, type SecurityEnvironment } from '../src/lib/security-config'

export class LocalDatabaseWriteError extends Error {
  constructor(readonly reason: string) {
    super('Local database operation refused [' + reason + ']. Review explicit local approvals and the disposable target.')
    this.name = 'LocalDatabaseWriteError'
  }
}
export interface LocalWriteTarget { url: string; adminUrl: string; database: string }
export type LocalSqlFactory = (url: string) => SQL | Promise<SQL>
const refuse = (reason: string): never => { throw new LocalDatabaseWriteError(reason) }
const OWNED_MARKER = 'voxbazaar.local_disposable=on'

export function assertLocalWriteTarget(e: SecurityEnvironment, operation: 'seed' | 'migrate' | 'reset'): LocalWriteTarget {
  if (!isExplicitLocalMode(e.NODE_ENV)) return refuse('NONLOCAL_ENVIRONMENT')
  if (e.VOXBAZAAR_ALLOW_LOCAL_DATABASE_WRITE !== '1') return refuse('LOCAL_WRITE_APPROVAL_REQUIRED')
  if (operation === 'reset' && (e.NODE_ENV?.trim() !== 'test' || e.VOXBAZAAR_ALLOW_LOCAL_DATABASE_RESET !== '1')) {
    return refuse('TEST_RESET_APPROVAL_REQUIRED')
  }
  if (!e.DATABASE_URL?.trim()) return refuse('EXPLICIT_DATABASE_URL_REQUIRED')
  let url: URL, database: string
  try { url = new URL(e.DATABASE_URL); database = decodeURIComponent(url.pathname.slice(1)) }
  catch { return refuse('INVALID_DATABASE_URL') }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.username || url.hash || url.search) return refuse('INVALID_DATABASE_URL')
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())) return refuse('NONLOCAL_HOST')
  if (Buffer.byteLength(database, 'utf8') > 48 || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(database)
    || /^(?:postgres|template0|template1)$/.test(database) || database.startsWith('pg_')) return refuse('UNSAFE_DATABASE_NAME')
  if (operation === 'reset' && !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*_test(?:_[a-z0-9]+)?$/.test(database)) return refuse('TEST_DATABASE_NAME_REQUIRED')
  const admin = new URL(url); admin.pathname = '/postgres'
  return { database, url: url.toString(), adminUrl: admin.toString() }
}

async function openLocal(url: string) {
  const { SQL } = await import('bun')
  return new SQL({ url, tls: false, max: 1, idleTimeout: 1, connectionTimeout: 10 })
}

export async function verifyLocalConnection(sql: SQL, expectedDatabase: string) {
  const rows = await sql.unsafe('select current_database() as database, host(inet_server_addr()) as address')
  if (rows.length !== 1 || rows[0].database !== expectedDatabase || !['127.0.0.1', '::1'].includes(rows[0].address)) {
    return refuse('SERVER_IDENTITY_MISMATCH')
  }
}

/** No foreign database is adopted. Only absent or tool-marked test databases can be recreated. */
export async function recreateLocalTestDatabase(e: SecurityEnvironment, open: LocalSqlFactory = openLocal) {
  const target = assertLocalWriteTarget(e, 'reset') // Before opening/importing a SQL client.
  let sql: SQL | undefined
  try {
    sql = await open(target.adminUrl)
    await verifyLocalConnection(sql, 'postgres')
    const state = await sql.unsafe('select d.oid, exists (select 1 from pg_db_role_setting s where s.setdatabase = d.oid and s.setrole = 0 and $2 = any(s.setconfig)) as owned from pg_database d where d.datname = $1', [target.database, OWNED_MARKER])
    if (state.length && state[0].owned !== true) return refuse('DATABASE_NOT_OWNED')
    if (state.length) await sql.unsafe('drop database "' + target.database + '" with (force)')
    await sql.unsafe('create database "' + target.database + '"')
    await sql.unsafe('alter database "' + target.database + '" set voxbazaar.local_disposable = \'on\'')
  } catch (error) {
    if (error instanceof LocalDatabaseWriteError) throw error
    throw new LocalDatabaseWriteError('RESET_FAILED')
  } finally { if (sql) { try { await sql.close({ timeout: 5 }) } catch {} } }
  return target
}

export async function withLocalDatabaseWrite<T>(e: SecurityEnvironment, operation: 'seed' | 'migrate', action: (sql: SQL) => Promise<T>, open: LocalSqlFactory = openLocal): Promise<T> {
  const target = assertLocalWriteTarget(e, operation)
  let sql: SQL | undefined
  try {
    sql = await open(target.url)
    await verifyLocalConnection(sql, target.database)
    return await action(sql)
  } catch (error) {
    if (error instanceof LocalDatabaseWriteError) throw error
    throw new LocalDatabaseWriteError('LOCAL_WRITE_FAILED')
  } finally { if (sql) { try { await sql.close({ timeout: 5 }) } catch {} } }
}
