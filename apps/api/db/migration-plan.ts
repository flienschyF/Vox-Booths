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
    // These versioned files are transactional/additive by policy. This is a guard, not a SQL parser.
    const code = sql.replace(/--[^\n]*/g, '')
    if (/\b(?:drop|truncate|commit|rollback|begin|concurrently)\b|\bdelete\s+from\b/i.test(code)) throw new Error('Unsupported destructive/nontransactional migration: ' + item.name)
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
export async function executeMigrations(driver: MigrationDriver, migrations: Migration[]) {
  return driver.locked(async db => {
    await db.initialize()
    const pending = pendingMigrations(migrations, await db.history())
    for (const migration of pending) await db.apply(migration)
    return pending.map(m => m.name)
  })
}
