// Local synthetic seed only. No resets, migrations, remote targets or fixed passwords.
import { assertLocalDatabaseWrite, verifyDisposableConnection, rejectReset } from './safety'
import { prepareSeedAccounts, type SeedAccount } from './seed-accounts'
import { loadDatabaseConfig } from '../src/lib/database-config'
import { loadMigrations, pendingMigrations } from './migration-plan'
import { CATEGORIES, SHOPS, PRODUCTS } from './fixtures.js'
import { open } from 'node:fs/promises'
import { assertPrivateCredentialsFile } from './credentials-file'

export async function seedLocal(e = process.env, accounts?: SeedAccount[]): Promise<SeedAccount[]> {
  const target = assertLocalDatabaseWrite(e, 'seed') // Must run before importing any DB/auth module.
  const config = loadDatabaseConfig(e)
  accounts ??= prepareSeedAccounts()
  const migrations = await loadMigrations()
  const { createDatabaseClient } = await import('../src/lib/database-client')
  const sql = createDatabaseClient(config, e)
  const textArray = (a: string[]) => '{' + a.map(s => '"' + String(s).replace(/["\\]/g, '') + '"').join(',') + '}'
  try {
  await sql.begin(async tx => {
    await verifyDisposableConnection(tx, target)
    await tx`select pg_catalog.pg_advisory_xact_lock(198616, 3002)`
    const history = await tx`select id, name, sha256 from voxbazaar.schema_migrations order by id`
    if (pendingMigrations(migrations, [...history]).length) throw new Error('Seed requires the complete verified migration history')
    const [{ n }] = await tx`select count(*)::int as n from users`
    if (n !== 0) throw new Error('Seed refuses an existing account set; use a new disposable database')
    for (const u of accounts) await tx`insert into users (id, email, password_hash, full_name, role, staff_role, shop_id)
      values (${u.id}, ${u.email}, ${await Bun.password.hash(u.password, { algorithm: 'argon2id' })}, ${u.fullName}, ${u.role}, ${u.staff}, ${u.shopId})`
    for (const [i,c] of CATEGORIES.entries()) await tx`insert into categories (slug, name, image, position) values (${c.slug}, ${c.name}, ${c.image}, ${i})`
    for (const s of SHOPS as any[]) {
      await tx`insert into shops (id, slug, owner_id, name, tagline, story, category, city, state, brand_color, logo, cover, instagram, website, status, founding, featured, shipping, policies)
        values (${s.id}, ${s.slug}, ${s.ownerId}, ${s.name}, ${s.tagline}, ${s.story}, ${s.category}, ${s.city}, ${s.state}, ${s.brandColor}, ${s.logo}, ${s.cover},
          ${s.instagram || ''}, ${s.website || ''}, 'approved', ${!!s.founding}, ${!!s.founding}, ${s.shipping}, ${s.policies})`
      await tx`insert into verifications (shop_id, status, data, submitted_at) values (${s.id}, 'verified', ${{ businessType: 'individual', homeBased: true }}, now())`
      await tx`insert into payout_accounts (shop_id, status) values (${s.id}, 'not_connected')`
    }
    for (const p of PRODUCTS as any[]) await tx`insert into products (id, slug, shop_id, title, category, description, materials, price_cents, sale_price_cents, stock, tags, images, video_url,
      variants, personalization, processing_days, weight_oz, dimensions, status, created_at, updated_at)
      values (${p.id}, ${p.slug}, ${p.shopId}, ${p.title}, ${p.category}, ${p.description || ''}, ${p.materials || ''}, ${p.priceCents}, ${p.salePriceCents ?? null},
        ${p.stock ?? null}, ${textArray(p.tags || [])}::text[], ${p.images || []}, ${p.videoUrl || ''}, ${p.variants ?? null}, ${p.personalization ?? null},
        ${p.processingDays ?? null}, ${p.weightOz ?? null}, ${p.dimensions || ''}, ${p.status}, ${p.createdAt}, ${p.createdAt})`
    await tx`insert into audit_log (actor, action) values ('system', 'Synthetic local marketplace seeded')`
  })
  return accounts // In-memory only; never logged.
  } finally { await sql.close({ timeout: 5 }) }
}
export async function main(args = process.argv.slice(2), e = process.env) {
  rejectReset(args)
  if (!args.includes('--apply')) {
    if (args.length && args.join(' ') !== '--dry-run') throw new Error('Use --dry-run or --apply --credentials-file=<absolute private path outside the repository>')
    console.log('OFFLINE SEED PLAN: Buyer A/B, synthetic sellers for existing catalog fixtures, Moderator, Support, Super Admin. No passwords generated, DB imported or SQL executed.')
    return
  }
  assertLocalDatabaseWrite(e, 'seed')
  if (args.some(a => a !== '--apply' && !a.startsWith('--credentials-file=')) || args.filter(a => a.startsWith('--credentials-file=')).length !== 1)
    throw new Error('Specify exactly one private --credentials-file outside the repository')
  const path = args.find(a => a.startsWith('--credentials-file='))!.slice('--credentials-file='.length)
  await assertPrivateCredentialsFile(path)
  const output = await open(path, 'wx', 0o600) // No overwrite; caller must review Windows directory ACLs.
  try {
    const accounts = prepareSeedAccounts()
    await output.writeFile(JSON.stringify(accounts.map(({id,email,password,role,staff}) => ({id,email,password,role,staff})), null, 2) + '\n')
    await output.sync()
    await seedLocal(e, accounts)
    console.log('Local synthetic seed completed. Credentials written only to the explicitly selected private file.')
  } finally { await output.close() }
}
if (import.meta.main) {
  try { await main() } catch { console.error('Seed command refused or failed; review local approval/configuration. No reset or automatic retry is available.'); process.exitCode = 1 }
}
