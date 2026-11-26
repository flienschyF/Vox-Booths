// Pure configuration: importing this module never opens a database connection.
export type DatabaseEnvironment = Record<string, string | undefined>
export interface DatabaseConfig {
  url: string; schema: 'public' | 'voxbazaar'; max: number; idleTimeout: number
  connectionTimeout: number; tls: 'disable' | 'verify-full'; caFile?: string
  mode: 'direct' | 'session'; hostname: string; purpose: DatabasePurpose
}
/** runtime = the API and its jobs (vb_app); migration = the migration runner (vb_migrator); mailer = the mail outbox worker (vb_mailer). */
export type DatabasePurpose = 'runtime' | 'migration' | 'mailer'
const SETTING: Record<DatabasePurpose, string> = { runtime: 'DATABASE_URL', migration: 'MIGRATION_DATABASE_URL', mailer: 'MAIL_WORKER_DATABASE_URL' }
const ROLE: Record<DatabasePurpose, string> = { runtime: 'vb_app', migration: 'vb_migrator', mailer: 'vb_mailer' }
export const isLocalEnvironment = (value: string | undefined) => value === 'development' || value === 'test'
export const isLoopback = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host.toLowerCase())
const invalid = (setting: string): never => { throw new Error('Unsafe database configuration: ' + setting) }
const integer = (value: string | undefined, fallback: number, max: number, name: string) => {
  if (value === undefined || value === '') return fallback
  if (!/^[1-9]\d*$/.test(value) || Number(value) > max) return invalid(name + ' must be an integer within 1..' + max)
  return Number(value)
}
export function parseDatabaseUrl(value: string, setting = 'DATABASE_URL'): URL {
  // An unencoded / ? # in a password ends the authority early, so the parser would report a misleading
  // "missing user". An @ after the first / ? # means the credentials were not percent-encoded.
  const afterScheme = /^[a-z][a-z0-9+.-]*:\/\/(.*)$/is.exec(value)?.[1]
  if (afterScheme) {
    const end = afterScheme.search(/[/?#]/)
    if (end >= 0 && afterScheme.indexOf('@', end) > end) return invalid(setting + ' credentials must be percent-encoded (reserved characters such as @ : / ? # in the user or password)')
  }
  let url: URL
  try { url = new URL(value) } catch { return invalid(setting + ' must be a PostgreSQL URL') }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.username || !url.pathname.slice(1) || url.hash)
    return invalid(setting + ' must be a PostgreSQL URL with a user and database')
  try { decodeURIComponent(url.username); decodeURIComponent(url.pathname.slice(1)) } catch { return invalid(setting + ' contains invalid encoding') }
  // URL startup/options parameters could override roles, TLS, host, or search_path.
  for (const key of url.searchParams.keys()) if (key !== 'sslmode') return invalid(setting + ' contains unsupported connection parameters')
  if (url.searchParams.getAll('sslmode').length > 1) return invalid(setting + ' has duplicate sslmode')
  return url
}
export function loadDatabaseConfig(e: DatabaseEnvironment, purpose: DatabasePurpose = 'runtime'): DatabaseConfig {
  const local = isLocalEnvironment(e.NODE_ENV)
  const setting = SETTING[purpose]
  const value = e[setting]?.trim() || (local && purpose === 'runtime' ? 'postgres://postgres:postgres@localhost:5432/voxbazaar' : '')
  if (!value) return invalid(setting + ' is required')
  const url = parseDatabaseUrl(value, setting), loopback = isLoopback(url.hostname)
  const mode = e.DATABASE_CONNECTION_MODE || 'direct'
  if (!['direct', 'session'].includes(mode) || url.port === '6543') return invalid('use a direct connection or Session Pooler; transaction pooling is unsupported')
  const schema = e.DATABASE_SCHEMA || (local && loopback && purpose === 'runtime' ? 'public' : 'voxbazaar')
  if (schema !== 'voxbazaar' && !(schema === 'public' && local && loopback && purpose === 'runtime')) return invalid('DATABASE_SCHEMA must be voxbazaar (public is legacy local runtime only)')
  const tls = e.DATABASE_SSL_MODE || url.searchParams.get('sslmode') || (local && loopback ? 'disable' : 'verify-full')
  if (!['disable', 'verify-full'].includes(tls) || (tls === 'disable' && !(local && loopback))) return invalid('DATABASE_SSL_MODE must verify TLS outside local loopback')
  if (url.searchParams.has('sslmode') && url.searchParams.get('sslmode') !== tls) return invalid('conflicting TLS configuration')
  if (e.DATABASE_SSL_CA_FILE && tls === 'disable') return invalid('DATABASE_SSL_CA_FILE requires TLS')
  const username = decodeURIComponent(url.username)
  // The legacy local default (any role on local loopback) applies to the API runtime only. The migration runner and the
  // mail worker always need their dedicated role, so a vb_app or vb_migrator URL can never start the mail worker.
  if (!local || !loopback || purpose !== 'runtime') {
    const role = ROLE[purpose]
    if (!new RegExp('^' + role + '(\\.[a-zA-Z0-9_-]+)?$').test(username)) return invalid(setting + ' must use the dedicated ' + role + ' role')
  }
  if (purpose === 'runtime' && e.MIGRATION_DATABASE_URL?.trim() === value) return invalid('runtime and migration URLs must be separate')
  if (purpose === 'mailer' && [e.DATABASE_URL, e.MIGRATION_DATABASE_URL].some((other) => other?.trim() === value)) return invalid('the mail worker URL must be separate from the API and migration URLs')
  url.search = ''
  return {
    url: url.toString(), schema, tls: tls as DatabaseConfig['tls'], hostname: url.hostname, mode: mode as DatabaseConfig['mode'], purpose,
    max: purpose === 'runtime' ? integer(e.DATABASE_POOL_MAX, 4, 20, 'DATABASE_POOL_MAX') : 1,
    idleTimeout: integer(e.DATABASE_IDLE_TIMEOUT_SECONDS, 30, 300, 'DATABASE_IDLE_TIMEOUT_SECONDS'),
    connectionTimeout: integer(e.DATABASE_CONNECT_TIMEOUT_SECONDS, 10, 60, 'DATABASE_CONNECT_TIMEOUT_SECONDS'),
    caFile: e.DATABASE_SSL_CA_FILE || undefined,
  }
}
