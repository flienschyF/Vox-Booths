import type { SQL, TransactionSQL } from 'bun'
import type { MigrationDriver } from './migration-plan'
import { assessMigrationPrivileges } from './migration-privileges'

// One stable database-local advisory lock, held by ONE reserved session across all commits.
export const MIGRATION_LOCK = [198616, 3001] as const
export type ReservedConnection = Awaited<ReturnType<SQL['reserve']>>
export interface MigrationDriverOptions {
  /**
   * Only the separately approved hosted executor (db/apply-hosted.ts) passes this. It must throw unless the live
   * privileges match the active, owner-approved hosted trust policy. Without it, the strict local-disposable
   * policy applies unchanged.
   */
  hostedPrivilegeGate?: (connection: ReservedConnection, localFacts: Record<string, boolean>) => Promise<void>
}
export function migrationDriver(client: SQL, options: MigrationDriverOptions = {}): MigrationDriver {
  return {
    async locked(fn) {
      const connection = await client.reserve()
      let locked = false
      try {
        const [result] = await connection`select pg_catalog.pg_try_advisory_lock(${MIGRATION_LOCK[0]}, ${MIGRATION_LOCK[1]}) as locked`
        if (!result?.locked) throw new Error('Another VoxBazaar migrator holds the advisory lock')
        locked = true
        const ownedTransaction = <T>(work: (tx: TransactionSQL) => Promise<T>) => connection.begin(async tx => {
          await tx.unsafe("set local role vb_owner")
          await tx.unsafe("set local search_path = pg_catalog, voxbazaar, pg_temp")
          await tx.unsafe("set local lock_timeout = '5s'")
          await tx.unsafe("set local statement_timeout = '60s'")
          return work(tx)
        })
        return await fn({
          async initialize() {
            const [identity] = await connection`select current_user as role, session_user as login`
            if (identity?.role !== 'vb_migrator' || identity?.login !== 'vb_migrator') throw new Error('Use a direct vb_migrator login; elevated/runtime identities are refused')
            const roles = await connection`select rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolinherit, rolcanlogin
              from pg_catalog.pg_roles where rolname in ('vb_owner','vb_migrator','vb_app')`
            if (roles.length !== 3 || roles.some(r => r.rolsuper || r.rolcreatedb || r.rolcreaterole || r.rolreplication || r.rolbypassrls || r.rolinherit ||
                (r.rolname === 'vb_owner' ? r.rolcanlogin : !r.rolcanlogin))) throw new Error('Role bootstrap attributes require separate review')
            const [schema] = await connection`select pg_catalog.pg_get_userbyid(nspowner) as owner from pg_catalog.pg_namespace where nspname = 'voxbazaar'`
            if (schema?.owner !== 'vb_owner') throw new Error('The private schema must be bootstrapped with owner vb_owner')
            const [grants] = await connection`select pg_catalog.pg_has_role('vb_migrator','vb_owner','MEMBER') as migrator_owner,
              pg_catalog.pg_has_role('vb_app','vb_owner','MEMBER') as app_owner,
              pg_catalog.pg_has_role('vb_app','vb_migrator','MEMBER') as app_migrator,
              exists (select 1 from pg_catalog.pg_auth_members m join pg_catalog.pg_roles r on r.oid=m.member where r.rolname='vb_app') as app_memberships,
              pg_catalog.has_schema_privilege('vb_app','voxbazaar','CREATE') as app_ddl,
              exists (select 1 from pg_catalog.pg_namespace ns where pg_catalog.has_schema_privilege('vb_app',ns.oid,'CREATE')) as app_other_ddl,
              pg_catalog.has_database_privilege('vb_app',current_database(),'CREATE') as app_db_ddl,
              pg_catalog.has_database_privilege('vb_app',current_database(),'TEMP') as app_temp`
            // Without an explicit hosted gate this path remains LOCAL and strict, irrespective of hosted-looking configuration.
            if (options.hostedPrivilegeGate) await options.hostedPrivilegeGate(connection, grants)
            else if (!assessMigrationPrivileges(grants, 'local-disposable').localPrivilegeChecksPassed)
              throw new Error('Runtime/migrator privileges require separate bootstrap review (including inherited PUBLIC TEMP)')
            const [legacy] = await connection`select count(*)::int as n from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
              where n.nspname='public' and c.relname in ('users','shops','products','orders','vendor_orders','stripe_webhook_events','seller_transfer_operations')`
            if (legacy.n) throw new Error('Existing public commerce objects need a separate adoption/data-move plan')
            await ownedTransaction(async tx => {
              const [history] = await tx`select pg_catalog.to_regclass('voxbazaar.schema_migrations') as present`
              if (!history.present) {
                const [objects] = await tx`select count(*)::int as n from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
                  where n.nspname='voxbazaar'`
                if (objects.n) throw new Error('Refusing to baseline an unversioned non-empty schema')
              }
              await tx.unsafe(`create table if not exists voxbazaar.schema_migrations (
                id text primary key check (id ~ '^[0-9]{4}$'), name text not null unique,
                sha256 char(64) not null check (sha256 ~ '^[a-f0-9]{64}$'),
                applied_at timestamptz not null default now(), applied_by text not null default session_user
              )`)
              const [table] = await tx`select pg_catalog.pg_get_userbyid(c.relowner) as owner from pg_catalog.pg_class c
                where c.oid = pg_catalog.to_regclass('voxbazaar.schema_migrations')`
              if (table?.owner !== 'vb_owner') throw new Error('Migration history must be owned by vb_owner')
              // Readiness checks use the runtime connection. Reconcile SELECT in this
              // same transaction even when every version is already applied or checksum validation fails.
              await tx.unsafe('revoke all on table voxbazaar.schema_migrations from public, vb_app')
              await tx.unsafe('grant select on table voxbazaar.schema_migrations to vb_app')
            })
          },
          async history() {
            return await ownedTransaction(async tx => [...await tx`select id, name, sha256 from voxbazaar.schema_migrations order by id`])
          },
          async apply(migration) {
            await ownedTransaction(async tx => {
              await tx.unsafe(migration.sql)
              await tx`insert into voxbazaar.schema_migrations (id, name, sha256) values (${migration.id}, ${migration.name}, ${migration.sha256})`
            })
          },
        })
      } finally {
        // A lost session also loses its advisory lock. Never return a possibly locked session to a pool.
        try { if (locked) await connection`select pg_catalog.pg_advisory_unlock(${MIGRATION_LOCK[0]}, ${MIGRATION_LOCK[1]})` }
        catch { await connection.close({ timeout: 0 }); throw new Error('Migration session unlock failed; connection discarded, inspect history before retry') }
        finally { connection.release() }
      }
    },
  }
}
