// This legacy schema command is restricted to explicitly approved local development/test.
import { withLocalDatabaseWrite, LocalDatabaseWriteError, type LocalSqlFactory } from './local-write-safety'
import type { SecurityEnvironment } from '../src/lib/security-config'

export async function main(args = process.argv.slice(2), e: SecurityEnvironment = process.env, open?: LocalSqlFactory) {
  if (args.length) throw new LocalDatabaseWriteError('UNSUPPORTED_ARGUMENTS')
  return await withLocalDatabaseWrite(e, 'migrate', async sql => {
    const schema = await Bun.file(new URL('./schema.sql', import.meta.url)).text()
    await sql.begin(async tx => { await tx.unsafe(schema) })
  }, open)
}
if (import.meta.main) {
  try { await main(); console.log('Local development schema is up to date.') }
  catch { console.error('Local migration refused or failed. Review explicit local approvals and target; no credentials are logged.'); process.exitCode = 1 }
}
