import { SQL } from 'bun'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { X509Certificate } from 'node:crypto'
import { isLocalEnvironment, isLoopback, type DatabaseConfig, type DatabaseEnvironment } from './database-config'
import { isObviousWeakSecret } from './credential-strength'

// Messages name settings only; they never include URLs, credentials, hostnames, file paths or file contents.
const refused = (reason: string): never => { throw new Error('Unsafe database connection: ' + reason) }
export const isSupabaseHost = (hostname: string) => /(^|\.)supabase\.(co|com|net|in)$/i.test(hostname)

/** Reads a CA bundle that must contain only PEM CA certificates and no private key. */
export function readCaCertificates(path: string, read: (path: string) => string = p => readFileSync(p, 'utf8')): string {
  if (!isAbsolute(path)) return refused('DATABASE_SSL_CA_FILE must be an absolute path')
  let text: string
  try { text = read(path) } catch { return refused('DATABASE_SSL_CA_FILE cannot be read') }
  try {
    const certificates = text.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)
    if (!certificates?.length || /PRIVATE KEY/.test(text)) throw new Error()
    for (const certificate of certificates) if (!new X509Certificate(certificate).ca) throw new Error()
  } catch { return refused('DATABASE_SSL_CA_FILE must contain only PEM CA certificates') }
  return text
}

/**
 * Checks applied before any client is constructed. Offline planning that only calls loadDatabaseConfig
 * (for example db:plan:hosted) never reads CA files or evaluates credentials.
 */
export function assertConnectionSafety(config: DatabaseConfig, e: DatabaseEnvironment = process.env) {
  if (config.tls === 'verify-full' && e.NODE_TLS_REJECT_UNAUTHORIZED?.trim() === '0')
    refused('NODE_TLS_REJECT_UNAUTHORIZED=0 would disable certificate verification')
  // Supabase server certificates chain to Supabase's own root CA, which is not in the system trust store.
  if (isSupabaseHost(config.hostname) && !config.caFile)
    refused('Supabase connections require DATABASE_SSL_CA_FILE with the Supabase root CA')
  if (!(isLocalEnvironment(e.NODE_ENV) && isLoopback(config.hostname))) {
    let password = ''
    try { password = decodeURIComponent(new URL(config.url).password) } catch { refused('database credentials are not valid') }
    if (Buffer.byteLength(password, 'utf8') < 16 || isObviousWeakSecret(password))
      refused('the database password must be at least 16 random characters outside local loopback development')
  }
}

export function databaseOptions(config: DatabaseConfig, ca?: string) {
  return {
    max: config.max, idleTimeout: config.idleTimeout, connectionTimeout: config.connectionTimeout,
    maxLifetime: 1800,
    tls: config.tls === 'disable' ? false : config.caFile
      ? { rejectUnauthorized: true, serverName: config.hostname, ca: ca ?? Bun.file(config.caFile) }
      : 'verify-full',
    // Applied to every new connection, including Session Pooler sessions.
    // Explicit pg_temp LAST prevents implicit temporary relations preceding application tables.
    // public and "$user" remain excluded from the private-schema path.
    connection: { search_path: 'pg_catalog,' + config.schema + ',pg_temp', application_name: 'voxbazaar-' + config.purpose },
  } satisfies SQL.Options
}

export function createDatabaseClient(config: DatabaseConfig, e: DatabaseEnvironment = process.env): SQL {
  assertConnectionSafety(config, e)
  const ca = config.tls !== 'disable' && config.caFile ? readCaCertificates(config.caFile) : undefined
  // Driver construction errors can echo the connection URL; replace them with a fixed message.
  try { return new SQL(config.url, databaseOptions(config, ca)) }
  catch { return refused('the database client could not be configured') }
}
