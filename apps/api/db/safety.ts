import { isLocalEnvironment, isLoopback, parseDatabaseUrl, type DatabaseEnvironment } from '../src/lib/database-config'

/** Fail before importing a SQL client. No reset operation is supported, even locally. */
export function assertLocalDatabaseWrite(e: DatabaseEnvironment, action: 'seed' | 'integration') {
  if (!isLocalEnvironment(e.NODE_ENV)) throw new Error('Database writes require explicit local development/test')
  if (!e.DATABASE_URL) throw new Error('DATABASE_URL is required; no seed/test fallback')
  const url = parseDatabaseUrl(e.DATABASE_URL)
  if (!isLoopback(url.hostname) || url.search || (url.port && url.port !== '5432'))
    throw new Error('Seed/integration operations require loopback PostgreSQL on port 5432 with no URL options')
  const database = decodeURIComponent(url.pathname.slice(1))
  if (!e.DISPOSABLE_DATABASE_NAME || database !== e.DISPOSABLE_DATABASE_NAME ||
      ['postgres','template0','template1','voxbazaar','voxbazaar-development'].includes(database.toLowerCase()))
    throw new Error('An exact, separately verified DISPOSABLE_DATABASE_NAME is required')
  if (e.LOCAL_DATABASE_WRITE_APPROVAL !== action + ':' + database)
    throw new Error('Explicit LOCAL_DATABASE_WRITE_APPROVAL is required for this action and database')
  if (e.DATABASE_SCHEMA !== 'voxbazaar') throw new Error('Local seed/integration requires DATABASE_SCHEMA=voxbazaar')
  if (e.STRIPE_SECRET_KEY || e.STRIPE_WEBHOOK_SECRET || e.RESEND_API_KEY || e.S3_BUCKET)
    throw new Error('Local fixtures require external payment/email/storage services to be disabled')
  return { database }
}
export function rejectReset(args: string[]) {
  if (args.some(a => /reset|drop|truncate/i.test(a))) throw new Error('Database resets are disabled. Provision a new, separately approved disposable database instead.')
}
