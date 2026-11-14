// Local candidate executor for the proposed 0008-0011 auth migrations. It applies them with the repository's OWN
// migration code (loadMigrations, assertMigrationPolicy, migrationDriver, executeMigrations from apps/api/db), so a
// candidate that passes here would pass the real executor once it is added to apps/api/db/migrations/manifest.json.
//
// LOCAL DISPOSABLE CLUSTERS ONLY. It connects over a Unix socket (PGHOST must be a directory) as vb_migrator, refuses a
// TCP connection, never reads DATABASE_URL or any credentials file, and (review finding F12) refuses unless the cluster
// carries the enrollment marker of docs/database/audit/tools/lib/disposable-guard.sh for VB_DISPOSABLE_TOKEN: a comment
// on database postgres bound to the token AND the cluster's system identifier, which no copy or forwarded socket of
// another server has. Never point it at Supabase.
//
// Usage:  PGHOST=/tmp PGPORT=55456 bun apply-candidates.ts <through-id>     e.g. 0009 applies the 0008 and 0009 candidates
//         bun apply-candidates.ts --check                                    offline: checksums + SQL policy, no database
//         bun apply-candidates.ts --print-checksums                          offline: current SHA-256 of each draft
//         bun apply-candidates.ts --write-checksums                          offline: pin the current drafts in candidates.json
import { readFile } from 'node:fs/promises'
import { SQL } from 'bun'
import { loadMigrations, assertMigrationPolicy, digest, executeMigrations, type Migration } from '../../../../../apps/api/db/migration-plan'
import { migrationDriver } from '../../../../../apps/api/db/migration-driver'

type Candidate = { id: string; name: string; draft: string; sha256: string }
const here = new URL('./', import.meta.url)
const candidates: Candidate[] = JSON.parse(await readFile(new URL('candidates.json', here), 'utf8'))

async function loadCandidates(through: string): Promise<Migration[]> {
  const out: Migration[] = []
  for (const [i, c] of candidates.entries()) {
    const id = String(8 + i).padStart(4, '0')
    if (c.id !== id || !new RegExp('^' + id + '_[a-z0-9_]+\\.sql$').test(c.name)) throw new Error('Non-contiguous candidate ' + c.id)
    if (c.id > through) break
    const bytes = await readFile(new URL(c.draft, here))
    if (digest(bytes) !== c.sha256) throw new Error(`Candidate checksum mismatch: ${c.name} (review, then update candidates.json)`)
    const sql = bytes.toString('utf8')
    assertMigrationPolicy(c.name, sql)
    out.push({ id: c.id, name: c.name, sha256: c.sha256, sql })
  }
  return out
}

const arg = process.argv[2] || ''
if (arg === '--print-checksums') {
  for (const c of candidates) console.log(c.id, digest(await readFile(new URL(c.draft, here))), c.name)
  process.exit(0)
}
if (arg === '--write-checksums') {   // author step after an edit; reviewers compare the result with --print-checksums
  const next = []
  for (const c of candidates) next.push({ ...c, sha256: digest(await readFile(new URL(c.draft, here))) })
  await Bun.write(new URL('candidates.json', here), '[\n' + next.map(c => '  ' + JSON.stringify(c)).join(',\n') + '\n]\n')
  process.exit(0)
}
if (arg === '--check') {
  const repo = await loadMigrations()
  const cand = await loadCandidates('9999')
  console.log(`OK ${repo.length} repository migrations + ${cand.length} candidates: checksums match and the repository SQL policy accepts every file`)
  process.exit(0)
}
if (!/^\d{4}$/.test(arg)) { console.error('usage: bun apply-candidates.ts <through-id> | --check | --print-checksums | --write-checksums'); process.exit(2) }

const host = process.env.PGHOST || '', port = process.env.PGPORT || '', token = process.env.VB_DISPOSABLE_TOKEN || ''
const refuse = (why: string): never => { console.error('Refusing: ' + why + ' (disposable cluster only; nothing was applied)'); process.exit(2) }
for (const v of ['PGHOSTADDR', 'PGSERVICE', 'PGSERVICEFILE', 'PGOPTIONS', 'DATABASE_URL', 'MIGRATION_DATABASE_URL']) if (process.env[v]) refuse(v + ' is set')
if (!host.startsWith('/')) refuse('PGHOST must be a local Unix-socket directory')
if (!/^[0-9]{2,5}$/.test(port) || port === '5432' || port === '6543') refuse('set an explicit non-default PGPORT')
if (!/^[a-f0-9]{32}$/.test(token)) refuse('VB_DISPOSABLE_TOKEN must be the 32-hex token the cluster was enrolled with')
const migrations = [...await loadMigrations(), ...await loadCandidates(arg)]
const client = new SQL({ path: `${host}/.s.PGSQL.${port}`, username: 'vb_migrator', database: 'postgres', max: 2 })
try {
  const [where] = await client`select pg_catalog.inet_server_addr() as addr,
    (select system_identifier::text from pg_catalog.pg_control_system()) as sysid,
    (select pg_catalog.shobj_description(d.oid, 'pg_database') from pg_catalog.pg_database d where d.datname = 'postgres') as marker`
  if (where?.addr !== null) throw new Error('Refusing: not a Unix-socket connection')
  if (where.marker !== `voxbazaar-disposable-replica token=${token} system=${where.sysid}`) throw new Error('Refusing: disposable enrollment marker missing or for another token/cluster')
  const applied = await executeMigrations(migrationDriver(client), migrations)
  console.log(applied.length ? 'APPLIED ' + applied.join(' ') : 'APPLIED nothing (already current)')
} catch (e: any) {
  console.log('REFUSED ' + String(e?.message || e).split('\n')[0])
  process.exitCode = 1
} finally {
  await client.close({ timeout: 0 })
}
