import { createDatabaseClient } from './database-client'
import { env } from './env'
import { DEFAULT_SETTINGS, type Settings } from './settings-defaults'
export { DEFAULT_SETTINGS, type Settings }

export const sql = createDatabaseClient(env.database)
export type Tx = typeof sql

export const uid = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
// Bun SQL encodes JS objects/arrays as JSON for jsonb columns. Never pass JSON.stringify output (it would be double-encoded).
export const j = (v: unknown): any => (v === undefined ? null : v)
/** Postgres text[] literal. Only used for slug-like values (tags). */
export const textArray = (a: string[]) => '{' + a.map((s) => '"' + String(s).replace(/["\\]/g, '') + '"').join(',') + '}'

export async function audit(actor: string, action: string, tx: Tx = sql) {
  await tx`insert into audit_log (actor, action) values (${actor}, ${action})`
}

export async function getSettings(tx: Tx = sql): Promise<Settings> {
  const rows = await tx`select key, value from settings`
  const out: any = structuredClone(DEFAULT_SETTINGS)
  for (const r of rows) out[r.key] = r.value
  return out
}
