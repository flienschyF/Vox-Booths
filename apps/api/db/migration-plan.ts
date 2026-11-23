import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export interface Migration { id: string; name: string; sha256: string; sql: string }
export interface MigrationReceipt { id: string; name: string; sha256: string }
export interface MigrationDatabase {
  initialize(): Promise<void>
  history(): Promise<MigrationReceipt[]>
  apply(migration: Migration): Promise<void>
}
export interface MigrationDriver { locked<T>(fn: (db: MigrationDatabase) => Promise<T>): Promise<T> }
export const digest = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex')

export { assertMigrationPolicy } from './migration-sql-policy'
import { assertMigrationPolicy } from './migration-sql-policy'

/** Offline only: no environment loading, Bun SQL, or network imports. */
export async function loadMigrations(directory = new URL('./migrations/', import.meta.url)): Promise<Migration[]> {
  const manifest = JSON.parse(await readFile(new URL('manifest.json', directory), 'utf8'))
  if (!Array.isArray(manifest) || !manifest.length) throw new Error('Invalid migration manifest')
  const present = (await readdir(fileURLToPath(directory))).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort()
  if (JSON.stringify(present) !== JSON.stringify(manifest.map(m => m?.name))) throw new Error('Migration files/order do not match the manifest')
  const migrations: Migration[] = []
  for (const [i, item] of manifest.entries()) {
    const id = String(i + 1).padStart(4, '0')
    if (item?.id !== id || typeof item.name !== 'string' || !new RegExp('^' + id + '_[a-z0-9_]+\\.sql$').test(item.name) ||
        !/^[a-f0-9]{64}$/.test(item.sha256 || '')) throw new Error('Invalid or non-contiguous migration identity')
    const bytes = await readFile(new URL(item.name, directory))
    if (digest(bytes) !== item.sha256) throw new Error('Migration file checksum mismatch: ' + item.name)
    const sql = bytes.toString('utf8')
    assertMigrationPolicy(item.name, sql)
    migrations.push({ id, name: item.name, sha256: item.sha256, sql })
  }
  return migrations
}
export function pendingMigrations(migrations: Migration[], history: MigrationReceipt[]): Migration[] {
  if (history.length > migrations.length) throw new Error('Database history contains unknown migrations')
  for (const [i, prior] of history.entries()) {
    const expected = migrations[i]
    if (!expected || prior.id !== expected.id || prior.name !== expected.name) throw new Error('Database history is unknown or not an ordered prefix')
    if (prior.sha256 !== expected.sha256) throw new Error('Applied migration checksum mismatch: ' + expected.name)
  }
  return migrations.slice(history.length)
}
/**
 * Staged apply (--to <id>): validates a stop point against the FULL verified manifest. It can only stop early: the
 * migrations up to and including <id> are applied in manifest order; none is skipped or reordered, and the manifest,
 * checksum and history checks above are unchanged (they always run against the full list).
 */
export function parseStopAt(migrations: Migration[], to: string | undefined): number {
  if (to === undefined) return migrations.length
  if (!/^\d{4}$/.test(to)) throw new Error('--to expects a four-digit migration id from the manifest')
  const index = migrations.findIndex(m => m.id === to)
  if (index < 0) throw new Error('--to names a migration that is not in the manifest')
  return index + 1
}
export async function executeMigrations(driver: MigrationDriver, migrations: Migration[], options: { to?: string } = {}) {
  const stopAt = parseStopAt(migrations, options.to)
  return driver.locked(async db => {
    await db.initialize()
    const history = await db.history()
    const pending = pendingMigrations(migrations, history)
    if (history.length > stopAt) throw new Error('Database history is already past --to; nothing is rolled back or skipped')
    const selected = pending.slice(0, stopAt - history.length)
    for (const migration of selected) await db.apply(migration)
    return selected.map(m => m.name)
  })
}
/** CLI helper: extracts "--to <id>" (at most once) and returns the remaining arguments unchanged. */
export function takeStopAtArgument(args: string[]): { to?: string; rest: string[] } {
  const rest: string[] = []; let to: string | undefined
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--to') { rest.push(args[i]!); continue }
    const value = args[i + 1]
    if (to !== undefined || value === undefined || value.startsWith('--')) throw new Error('--to expects exactly one migration id')
    to = value; i++
  }
  return { to, rest }
}
