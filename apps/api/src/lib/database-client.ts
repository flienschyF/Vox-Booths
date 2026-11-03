import { SQL } from 'bun'
import type { DatabaseConfig } from './database-config'

export function databaseOptions(config: DatabaseConfig) {
  return {
    max: config.max, idleTimeout: config.idleTimeout, connectionTimeout: config.connectionTimeout,
    maxLifetime: 1800,
    tls: config.tls === 'disable' ? false : config.caFile
      ? { rejectUnauthorized: true, serverName: config.hostname, ca: Bun.file(config.caFile) }
      : 'verify-full',
    // Applied to every new connection, including Session Pooler sessions.
    // public and "$user" are excluded from the private-schema path.
    connection: { search_path: 'pg_catalog,' + config.schema, application_name: 'voxbazaar-' + config.purpose },
  } satisfies SQL.Options
}
export const createDatabaseClient = (config: DatabaseConfig) => new SQL(config.url, databaseOptions(config))
