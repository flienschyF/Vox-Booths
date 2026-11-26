// Pure helpers for scripts/setup-env-supabase.ts. No I/O except the CA-file check, so the URL building and the
// rendered file can be tested with fake values. Errors carry only a check name, never a value.
import { existsSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { randomBytes } from 'node:crypto'
import { loadDatabaseConfig } from '../src/lib/database-config'
import { assertConnectionSafety, isSupabaseHost } from '../src/lib/database-client'

export class SetupCheckError extends Error {
  constructor(readonly check: string) { super(check) }
}
const fail = (check: string): never => { throw new SetupCheckError(check) }

export interface SupabaseEnvInput { projectRef: string; poolerHost: string; password: string; caFile: string }

const REF = /^[a-z0-9]{10,40}$/
const HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i

/** Percent-encodes the password for the URL userinfo; reserved characters (@ : / ? # % $ and so on) never survive raw. */
export const encodePassword = (password: string) => encodeURIComponent(password)

/** postgres://vb_app.<ref>:<encoded password>@<host>:5432/postgres, with no query parameters. */
export function buildDatabaseUrl(input: Pick<SupabaseEnvInput, 'projectRef' | 'poolerHost' | 'password'>): string {
  const ref = input.projectRef.trim(), host = input.poolerHost.trim().toLowerCase()
  if (!REF.test(ref)) fail('project-ref')
  if (!HOST.test(host) || !isSupabaseHost(host)) fail('pooler-host')
  if (!input.password || /[\r\n]/.test(input.password)) fail('password')
  return 'postgres://vb_app.' + ref + ':' + encodePassword(input.password) + '@' + host + ':5432/postgres'
}

export function checkCaFile(caFile: string) {
  if (!isAbsolute(caFile) || /['\r\n]/.test(caFile)) fail('ca-file-path')
  if (!existsSync(caFile) || !statSync(caFile).isFile()) fail('ca-file-exists')
}

export const generateJwtSecret = () => randomBytes(48).toString('base64url')

/** The values the setup writes, checked with the API's own loadDatabaseConfig and connection-safety rules. */
export function buildValues(input: SupabaseEnvInput, jwtSecret = generateJwtSecret()) {
  const DATABASE_URL = buildDatabaseUrl(input)
  checkCaFile(input.caFile)
  const env = {
    NODE_ENV: 'development', DATABASE_URL, DATABASE_CONNECTION_MODE: 'session', DATABASE_SCHEMA: 'voxbazaar',
    DATABASE_SSL_MODE: 'verify-full', DATABASE_SSL_CA_FILE: input.caFile,
  }
  let config
  try { config = loadDatabaseConfig(env) } catch { return fail('database-config') }
  try { assertConnectionSafety(config, env) } catch { return fail('connection-safety') }
  if (config.mode !== 'session' || config.schema !== 'voxbazaar' || config.tls !== 'verify-full' || config.purpose !== 'runtime') fail('database-config')
  return { DATABASE_URL, DATABASE_SSL_CA_FILE: input.caFile, JWT_SECRET: jwtSecret }
}

/**
 * Copies the template line by line, replacing only the values of the given keys. Values are single-quoted so that
 * Bun's env loader keeps them literally (no $ expansion, spaces in paths kept).
 */
export function renderEnv(template: string, values: Record<string, string>): string {
  const seen = new Set<string>()
  const out = template.split(/\r?\n/).map((line) => {
    const m = /^([A-Z0-9_]+)=/.exec(line)
    if (!m || !(m[1] in values)) return line
    seen.add(m[1])
    return m[1] + "='" + values[m[1]] + "'"
  }).join('\n')
  for (const key of Object.keys(values)) if (!seen.has(key)) fail('template-' + key)
  return out
}
