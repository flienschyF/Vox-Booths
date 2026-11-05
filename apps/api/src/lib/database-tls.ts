import type { SQL } from 'bun'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { X509Certificate } from 'node:crypto'
import { databaseCredentialProblem, isExplicitLocalMode } from './security-config'

export type DatabaseEnvironment = Record<string, string | undefined>
const configurationFailures = {
  INVALID_CONFIGURATION: 'Review DATABASE_URL and SUPABASE_CA_CERT_PATH privately.',
  DATABASE_URL_MISSING: 'DATABASE_URL is missing or empty.',
  DATABASE_URL_INVALID: 'DATABASE_URL is not a complete, valid PostgreSQL URL.',
  DATABASE_URL_CREDENTIALS_UNENCODED: 'DATABASE_URL credentials contain reserved characters (such as ? / # @ &); percent-encode the username and password.',
  DATABASE_URL_USERNAME_MISSING: 'DATABASE_URL must include a username.',
  DATABASE_URL_DATABASE_MISSING: 'DATABASE_URL must include a database name.',
  DATABASE_URL_PARAMETERS_UNSUPPORTED: 'DATABASE_URL contains unsupported or duplicate connection parameters.',
  DATABASE_CREDENTIALS_UNSAFE: 'DATABASE_URL requires independent, strong authentication outside explicit local loopback development.',
  DATABASE_ROLE_UNSAFE: 'DATABASE_URL must use a dedicated non-administrator application role outside local development.',
  CA_PATH_MISSING: 'SUPABASE_CA_CERT_PATH is required for Supabase.',
  CA_PATH_INVALID: 'SUPABASE_CA_CERT_PATH must be an absolute filesystem path.',
  CA_FILE_MISSING: 'The CA certificate file does not exist.',
  CA_FILE_UNREADABLE: 'The CA certificate file cannot be read.',
  CA_CERTIFICATE_INVALID: 'The CA file must contain valid PEM CA certificates and no private key.',
  TLS_CONFIGURATION_UNSUPPORTED: 'The selected TLS configuration is unsupported; certificate and hostname verification must remain enabled.',
} as const
export type DatabaseConfigurationFailure = keyof typeof configurationFailures
export class DatabaseConfigurationError extends Error {
  readonly reason: DatabaseConfigurationFailure
  constructor(setting: 'DATABASE_URL' | 'SUPABASE_CA_CERT_PATH' | 'TLS policy', reason: DatabaseConfigurationFailure = 'INVALID_CONFIGURATION') {
    super('Invalid database configuration. Review ' + setting + '. ' + configurationFailures[reason])
    this.reason = reason
    this.name = 'DatabaseConfigurationError'
  }
  get publicMessage() {
    return 'Database configuration failed [' + this.reason + ']: ' + configurationFailures[this.reason]
  }
}

/** No connection is constructed here. Certificate errors never include file contents or paths. */
export function configureDatabase(e: DatabaseEnvironment, readCa = (path: string) => readFileSync(path, 'utf8')) {
  const caPath = e.SUPABASE_CA_CERT_PATH?.trim() || ''
  const suppliedUrl = e.DATABASE_URL?.trim()
  const local = isExplicitLocalMode(e.NODE_ENV)
  if ((caPath || !local) && !suppliedUrl) throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_MISSING')
  // An unencoded ? / # in a password ends the authority early, so the parser would otherwise report a
  // misleading "username missing". A '@' after the first / ? # means the credentials were not percent-encoded.
  const afterScheme = suppliedUrl?.match(/^[a-z][a-z0-9+.-]*:\/\/(.*)$/is)?.[1]
  if (afterScheme) {
    const end = afterScheme.search(/[/?#]/)
    if (end >= 0 && afterScheme.indexOf('@', end) > end)
      throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_CREDENTIALS_UNENCODED')
  }
  let url: URL
  try {
    url = new URL(suppliedUrl || 'postgres://postgres:postgres@localhost:5432/voxbazaar')
    decodeURIComponent(url.username); decodeURIComponent(url.password); decodeURIComponent(url.pathname.slice(1))
  } catch { throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_INVALID') }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.hash)
    throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_INVALID')
  if (!url.username) throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_USERNAME_MISSING')
  if (!url.pathname.slice(1)) throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_DATABASE_MISSING')
  // Prevent URL options from overriding the target, CA, TLS or startup settings.
  if ([...url.searchParams.keys()].some(key => key !== 'sslmode') || url.searchParams.getAll('sslmode').length > 1)
    throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_PARAMETERS_UNSUPPORTED')

  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
  const credentialProblem = databaseCredentialProblem(url, e)
  if (credentialProblem) throw new DatabaseConfigurationError('DATABASE_URL', credentialProblem)
  const supabase = /(^|\.)supabase\.(co|com|net|in)$/i.test(url.hostname)
  if (supabase && !caPath) throw new DatabaseConfigurationError('TLS policy', 'CA_PATH_MISSING')
  if (supabase && url.port === '6543') throw new DatabaseConfigurationError('TLS policy', 'TLS_CONFIGURATION_UNSUPPORTED')
  const mode = url.searchParams.get('sslmode') || (local && loopback && !caPath ? 'disable' : 'verify-full')
  if (!['disable', 'verify-full'].includes(mode) || (mode === 'disable' && (!local || !loopback || caPath)) ||
      (mode === 'verify-full' && e.NODE_TLS_REJECT_UNAUTHORIZED === '0'))
    throw new DatabaseConfigurationError('TLS policy', 'TLS_CONFIGURATION_UNSUPPORTED')

  let ca: string | undefined
  if (caPath) {
    if (!isAbsolute(caPath)) throw new DatabaseConfigurationError('SUPABASE_CA_CERT_PATH', 'CA_PATH_INVALID')
    try { ca = readCa(caPath) }
    catch (error: any) {
      throw new DatabaseConfigurationError('SUPABASE_CA_CERT_PATH', error?.code === 'ENOENT' ? 'CA_FILE_MISSING' : 'CA_FILE_UNREADABLE')
    }
    try {
      const certificates = ca.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)
      if (!certificates?.length || /PRIVATE KEY/.test(ca)) throw new Error()
      for (const certificate of certificates) if (!new X509Certificate(certificate).ca) throw new Error()
    } catch { throw new DatabaseConfigurationError('SUPABASE_CA_CERT_PATH', 'CA_CERTIFICATE_INVALID') }
  }
  url.search = '' // The validated TLS policy is applied explicitly below.
  const options: SQL.Options = {
    tls: mode === 'disable' ? false : {
      rejectUnauthorized: true,
      serverName: url.hostname.replace(/^\[|\]$/g, ''),
      ...(ca ? { ca } : {}),
    },
  }
  return { url: url.toString(), caPath, options }
}
