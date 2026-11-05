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

const FORBIDDEN = /\b(?:drop|truncate|commit|rollback|begin|concurrently)\b|\bdelete\s+from\b/i
// CREATE [OR REPLACE] FUNCTION <header> AS $tag$ <body> $tag$ <trailer>;  (header/trailer hold no ; or $)
const FUNCTION_DEFINITION = /\bcreate\s+(?:or\s+replace\s+)?function\b([^;$]*?)\bas\s+(\$[A-Za-z_]*\$)([\s\S]*?)\2([^;$]*);/gi
const PINNED_SEARCH_PATH = /\bset\s+search_path\s*(?:=|to)\s*pg_catalog\s*,\s*voxbazaar\s*,\s*pg_temp\b/i

/**
 * Versioned files are transactional and additive by policy. This is a guard, not a SQL parser.
 * PL/pgSQL needs BEGIN ... END for its blocks, which is block syntax rather than transaction control, so BEGIN is
 * accepted only inside a CREATE FUNCTION body written in plpgsql or sql. Every other forbidden word stays forbidden
 * everywhere, including inside function bodies; bodies may not use dynamic EXECUTE; dollar-quoted code outside a
 * function definition (for example a DO block) is refused; and SECURITY DEFINER functions must pin search_path.
 */
export function assertMigrationPolicy(name: string, sql: string) {
  const refuse = (why: string): never => { throw new Error('Unsupported destructive/nontransactional migration: ' + name + ' (' + why + ')') }
  const code = sql.replace(/--[^\n]*/g, '')
  const outside = code.replace(FUNCTION_DEFINITION, (_whole, header: string, _tag: string, body: string, trailer: string) => {
    const options = header + ' ' + trailer
    if (!/\blanguage\s+(?:plpgsql|sql)\b/i.test(options)) refuse('functions must be LANGUAGE plpgsql or sql')
    if (FORBIDDEN.test(body.replace(/\bbegin\b/gi, ''))) refuse('forbidden statement inside a function body')
    if (/\bexecute\b/i.test(body)) refuse('dynamic EXECUTE inside a function body')
    if (/\bsecurity\s+definer\b/i.test(options) && !PINNED_SEARCH_PATH.test(options)) refuse('SECURITY DEFINER requires SET search_path = pg_catalog, voxbazaar, pg_temp')
    return ' function_definition; '
  })
  if (/\$[A-Za-z_]*\$/.test(outside)) refuse('dollar-quoted code outside CREATE FUNCTION')
  if (FORBIDDEN.test(outside)) refuse('forbidden statement')
}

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
export async function executeMigrations(driver: MigrationDriver, migrations: Migration[]) {
  return driver.locked(async db => {
    await db.initialize()
    const pending = pendingMigrations(migrations, await db.history())
    for (const migration of pending) await db.apply(migration)
    return pending.map(m => m.name)
  })
}
