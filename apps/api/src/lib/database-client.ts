import { SQL } from 'bun'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { X509Certificate } from 'node:crypto'
import { isLocalEnvironment, isLoopback, type DatabaseConfig, type DatabaseEnvironment } from './database-config'
import { isObviousWeakSecret } from './credential-strength'

// Messages name settings only; they never include URLs, credentials, hostnames, file paths or file contents.
const refused = (reason: string): never => { throw new Error('Unsafe database connection: ' + reason) }
export const isSupabaseHost = (hostname: string) => /(^|\.)supabase\.(co|com|net|in)$/i.test(hostname)

/**
 * A CA bundle must contain only PEM CA certificates and no private key. Shared by both sources, so a
 * bundle taken from the environment is checked exactly as strictly as one read from a file. `setting`
 * only names which setting a message should blame; the certificate text is never included.
 */
export function validateCaText(text: string, setting: string): string {
  try {
    const certificates = text.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)
    if (!certificates?.length || /PRIVATE KEY/.test(text)) throw new Error()
    for (const certificate of certificates) if (!new X509Certificate(certificate).ca) throw new Error()
  } catch { return refused(setting + ' must contain only PEM CA certificates') }
  return text
}

/** Reads a CA bundle from an absolute path. Used for local development and wherever a file is available. */
export function readCaCertificates(path: string, read: (path: string) => string = p => readFileSync(p, 'utf8')): string {
  if (!isAbsolute(path)) return refused('DATABASE_SSL_CA_FILE must be an absolute path')
  let text: string
  try { text = read(path) } catch { return refused('DATABASE_SSL_CA_FILE cannot be read') }
  return validateCaText(text, 'DATABASE_SSL_CA_FILE')
}

/**
 * Decodes a base64 CA bundle supplied in the environment, for hosts that provide variables but no
 * writable file (Railway, for example). Takes precedence over DATABASE_SSL_CA_FILE when both are set.
 */
export function decodeCaFromEnvironment(value: string): string {
  const trimmed = value.trim()
  // Refuse anything that is not plain base64 before decoding, so pasted PEM text or a quoted value fails
  // with a clear message instead of decoding to nonsense and then failing as "not a certificate".
  if (!trimmed || !/^[A-Za-z0-9+/=\s]+$/.test(trimmed)) return refused('DATABASE_SSL_CA_B64 must be base64, without quotes or PEM text')
  let text: string
  try {
    const buffer = Buffer.from(trimmed, 'base64')
    if (!buffer.length) throw new Error()
    text = buffer.toString('utf8')
  } catch { return refused('DATABASE_SSL_CA_B64 could not be decoded') }
  return validateCaText(text, 'DATABASE_SSL_CA_B64')
}

/** The CA bundle for this connection, from the environment first, then the configured file. */
export function resolveCaCertificates(config: DatabaseConfig, e: DatabaseEnvironment = process.env): string | undefined {
  if (config.tls === 'disable') return undefined
  const inline = e.DATABASE_SSL_CA_B64?.trim()
  if (inline) return decodeCaFromEnvironment(inline)
  return config.caFile ? readCaCertificates(config.caFile) : undefined
}

/**
 * Checks applied before any client is constructed. Offline planning that only calls loadDatabaseConfig
 * (for example db:plan:hosted) never reads CA files or evaluates credentials.
 */
export function assertConnectionSafety(config: DatabaseConfig, e: DatabaseEnvironment = process.env) {
  if (config.tls === 'verify-full' && e.NODE_TLS_REJECT_UNAUTHORIZED?.trim() === '0')
    refused('NODE_TLS_REJECT_UNAUTHORIZED=0 would disable certificate verification')
  // Supabase server certificates chain to Supabase's own root CA, which is not in the system trust store.
  // The bundle may come from a file or, where no file is available, from DATABASE_SSL_CA_B64.
  if (isSupabaseHost(config.hostname) && !config.caFile && !e.DATABASE_SSL_CA_B64?.trim())
    refused('Supabase connections require the Supabase root CA in DATABASE_SSL_CA_FILE or DATABASE_SSL_CA_B64')
  if (config.tls === 'disable' && e.DATABASE_SSL_CA_B64?.trim()) refused('DATABASE_SSL_CA_B64 requires TLS')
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
    // A bundle passed in `ca` (from a file or from DATABASE_SSL_CA_B64) is pinned explicitly; with neither,
    // verification falls back to the system trust store. Keyed on `ca` as well as caFile, so an
    // environment-provided bundle is not silently dropped when no file is configured.
    tls: config.tls === 'disable' ? false : ca || config.caFile
      ? { rejectUnauthorized: true, serverName: config.hostname, ca: ca ?? Bun.file(config.caFile!) }
      : 'verify-full',
    // Applied to every new connection, including Session Pooler sessions.
    // Explicit pg_temp LAST prevents implicit temporary relations preceding application tables.
    // public and "$user" remain excluded from the private-schema path.
    connection: { search_path: 'pg_catalog,' + config.schema + ',pg_temp', application_name: 'voxbazaar-' + config.purpose },
  } satisfies SQL.Options
}

export function createDatabaseClient(config: DatabaseConfig, e: DatabaseEnvironment = process.env): SQL {
  assertConnectionSafety(config, e)
  const ca = resolveCaCertificates(config, e)
  // Driver construction errors can echo the connection URL; replace them with a fixed message.
  try { return new SQL(config.url, databaseOptions(config, ca)) }
  catch { return refused('the database client could not be configured') }
}
