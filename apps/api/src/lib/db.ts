import { SQL } from 'bun'
import { env } from './env'
import { DatabaseConfigurationError } from './database-tls'

export const sql = (() => {
  try { return new SQL(env.databaseUrl, env.databaseOptions) }
  catch { throw new DatabaseConfigurationError('DATABASE_URL') }
})()
export type Tx = typeof sql

export const uid = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
// Bun SQL encodes JS objects/arrays as JSON for jsonb columns. Never pass JSON.stringify output (it would be double-encoded).
export const j = (v: unknown): any => (v === undefined ? null : v)
/** Postgres text[] literal. Only used for slug-like values (tags). */
export const textArray = (a: string[]) => '{' + a.map((s) => '"' + String(s).replace(/["\\]/g, '') + '"').join(',') + '}'

export async function audit(actor: string, action: string, tx: Tx = sql) {
  await tx`insert into audit_log (actor, action) values (${actor}, ${action})`
}

export const DEFAULT_SETTINGS = {
  platformFeeRate: 0.05,
  foundingQuota: 100,
  homeBanner: { enabled: false, title: '', body: '', linkText: '', linkUrl: '' },
  featuredShopIds: [] as string[],
  featuredProductIds: [] as string[],
  fallbackTaxRates: { VA: 0.06, MD: 0.06, DC: 0.06, NC: 0.07, PA: 0.06, VT: 0.06, TX: 0.0825, NY: 0.08875, CA: 0.0725, TN: 0.0925, OR: 0, ME: 0.055 } as Record<string, number>,
}
export type Settings = typeof DEFAULT_SETTINGS

export async function getSettings(tx: Tx = sql): Promise<Settings> {
  const rows = await tx`select key, value from settings`
  const out: any = structuredClone(DEFAULT_SETTINGS)
  for (const r of rows) out[r.key] = r.value
  return out
}
