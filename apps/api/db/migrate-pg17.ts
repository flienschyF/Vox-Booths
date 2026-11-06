// Explicit PG17-only disposable entry point. The existing PG16 CLI remains unchanged.
import { loadMigrations, executeMigrations } from './migration-plan'
import { assertPg17DatabaseWrite as assertLocalDatabaseWrite, verifyPg17Connection as verifyDisposableConnection } from './safety-pg17'
import { loadDatabaseConfig } from '../src/lib/database-config'

export async function main(args = process.argv.slice(2), e = process.env) {
  if (args.some(a => !['--dry-run', '--apply', '--confirm-reviewed-migrations'].includes(a)) ||
      (args.includes('--dry-run') && args.includes('--apply'))) throw new Error('Use --dry-run (offline default), or separately approved --apply --confirm-reviewed-migrations')
  const migrations = await loadMigrations()
  if (!args.includes('--apply')) {
    console.log('OFFLINE PLAN ONLY: database history/privileges are not inspected; no connection or SQL execution.')
    for (const m of migrations) console.log(m.id + ' ' + m.name + ' sha256=' + m.sha256)
    return
  }
  if (!args.includes('--confirm-reviewed-migrations')) throw new Error('Explicit reviewed-migration confirmation is required')
  const target = assertLocalDatabaseWrite(e, 'migration')
  const config = loadDatabaseConfig(e, 'migration')
  const { createDatabaseClient } = await import('../src/lib/database-client')
  const { migrationDriver } = await import('./migration-driver')
  const client = createDatabaseClient(config, e)
  try {
    await verifyDisposableConnection(client, target)
    const applied = await executeMigrations(migrationDriver(client), migrations)
    console.log(applied.length ? 'Applied: ' + applied.join(', ') : 'Verified checksums; no pending migrations.')
  } finally { await client.close({ timeout: 5 }) }
}
if (import.meta.main) {
  try { await main() } catch {
    // Provider/driver errors can contain query parameters or connection URLs. Never echo them.
    console.error('Migration command failed; no automatic retry. Review configuration, bootstrap, checksums and database history with an authorized operator.')
    process.exitCode = 1
  }
}
