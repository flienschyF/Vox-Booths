// Local candidate executor for the proposed 0008-0011 auth migrations. It applies them with the repository's OWN
// migration code (loadMigrations, assertMigrationPolicy, migrationDriver, executeMigrations from apps/api/db), so a
// candidate that passes here would pass the real executor once it is added to apps/api/db/migrations/manifest.json.
//
// LOCAL DISPOSABLE CLUSTERS ONLY. It connects over a Unix socket (PGHOST must be a directory) as vb_migrator, refuses a
// TCP connection, and is meant to be run by run-tests.sh after the disposable guard has verified the cluster. It never
// reads DATABASE_URL or any credentials file. Never point it at Supabase.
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

const host = process.env.PGHOST || '', port = process.env.PGPORT || '5432'
if (!host.startsWith('/')) { console.error('Refusing: PGHOST must be a local Unix-socket directory (disposable cluster only)'); process.exit(2) }
const migrations = [...await loadMigrations(), ...await loadCandidates(arg)]
const client = new SQL({ path: `${host}/.s.PGSQL.${port}`, username: 'vb_migrator', database: process.env.PGDATABASE || 'postgres', max: 2 })
try {
  const [where] = await client`select pg_catalog.inet_server_addr() as addr`
  if (where?.addr !== null) throw new Error('Refusing: not a Unix-socket connection')
  const applied = await executeMigrations(migrationDriver(client), migrations)
  console.log(applied.length ? 'APPLIED ' + applied.join(' ') : 'APPLIED nothing (already current)')
} catch (e: any) {
  console.log('REFUSED ' + String(e?.message || e).split('\n')[0])
  process.exitCode = 1
} finally {
  await client.close({ timeout: 0 })
}
