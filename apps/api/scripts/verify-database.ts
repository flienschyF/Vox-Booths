// Separate opt-in probe: no API handlers, migration, seed or schema imports.
import { SQL } from 'bun'
import { configureDatabase, DatabaseConfigurationError, type DatabaseEnvironment } from '../src/lib/database-tls'

interface VerificationClient {
  unsafe(query: string): PromiseLike<unknown>
  close(options: { timeout: number }): PromiseLike<void>
}
type OpenConnection = (url: string, options: SQL.Options) => VerificationClient
class CloseFailure extends Error {}
class VerificationFailure extends Error {}

/** Return only fixed messages, never a driver message, URL, certificate or credentials. */
export function verificationErrorMessage(error: unknown): string {
  if (error instanceof VerificationFailure) return error.message
  if (error instanceof DatabaseConfigurationError) return error.publicMessage
  if (error instanceof CloseFailure) return 'Database verification failed while closing the connection.'
  let current: any = error
  for (let depth = 0; current && depth < 3; depth++, current = current.cause) {
    const code = typeof current.code === 'string' ? current.code : ''
    if (code === 'ERR_TLS_CERT_ALTNAME_INVALID') return 'Database TLS verification failed: certificate hostname mismatch.'
    if (/TLS|SSL|CERT/.test(code) || /certificate|self.signed|\bTLS\b|\bSSL\b/i.test(String(current.message || '')))
      return 'Database TLS verification failed. Check the endpoint hostname and trusted CA certificate; no insecure retry was attempted.'
  }
  return 'Database connection verification failed. Check the private configuration and endpoint; no retry was attempted.'
}

export async function verifyDatabase(e: DatabaseEnvironment, open: OpenConnection = (url, options) => new SQL(url, options)) {
  let client: VerificationClient | undefined
  let failure: unknown
  let failed = false
  try {
    // A verifier must never accidentally fall back to the existing local service.
    if (!e.DATABASE_URL?.trim()) throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_MISSING')
    const config = configureDatabase(e)
    client = open(config.url, { ...config.options, max: 1, connectionTimeout: 10, idleTimeout: 1 })
    const rows = await client.unsafe('SELECT 1')
    if (!Array.isArray(rows) || rows.length !== 1 || Object.values(rows[0] || {})[0] !== 1)
      throw new Error('Unexpected verification result')
  } catch (error) { failed = true; failure = error }
  finally {
    if (client) {
      try { await client.close({ timeout: 5 }) }
      catch { if (!failed) { failed = true; failure = new CloseFailure() } }
    }
  }
  if (failed) throw new VerificationFailure(verificationErrorMessage(failure))
}

export async function main(args = process.argv.slice(2), e = process.env, open?: OpenConnection) {
  if (!args.length) { console.log('No connection attempted. Use --check-config offline, or --run after connection approval.'); return }
  if (args.length === 1 && args[0] === '--check-config') {
    if (!e.DATABASE_URL?.trim()) throw new DatabaseConfigurationError('DATABASE_URL', 'DATABASE_URL_MISSING')
    configureDatabase(e)
    console.log('Database configuration checks passed; no connection attempted. TLS handshake remains unverified.')
    return
  }
  if (args.length !== 1 || args[0] !== '--run') throw new VerificationFailure('Use only --run after connection approval, or --check-config offline.')
  await verifyDatabase(e, open)
  console.log('Database SELECT 1 verification passed; connection closed.')
}
if (import.meta.main) {
  try { await main() }
  catch (error) {
    // verifyDatabase already sanitized provider errors; do not print arbitrary exception objects.
    console.error(verificationErrorMessage(error))
    process.exitCode = 1
  }
}
