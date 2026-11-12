// Local synthetic seed only. No resets, migrations, remote targets or fixed passwords.
import { assertLocalDatabaseWrite, verifyDisposableConnection, rejectReset } from './safety'
import { prepareSeedAccounts, type SeedAccount } from './seed-accounts'
import { loadDatabaseConfig } from '../src/lib/database-config'
import { loadMigrations, pendingMigrations } from './migration-plan'
import { CATEGORIES, SHOPS, PRODUCTS } from './fixtures.js'
import { buildDemoOrders, demoStockChanges, demoHistory } from './demo-orders'
import { open } from 'node:fs/promises'
import { assertPrivateCredentialsFile } from './credentials-file'

export async function seedLocal(e = process.env, accounts?: SeedAccount[]): Promise<SeedAccount[]> {
  const target = assertLocalDatabaseWrite(e, 'seed') // Must run before importing any DB/auth module.
  const config = loadDatabaseConfig(e)
  accounts ??= prepareSeedAccounts()
  const migrations = await loadMigrations()
  const { createDatabaseClient } = await import('../src/lib/database-client')
  const sql = createDatabaseClient(config, e)
  try {
  await sql.begin(async tx => {
    await verifyDisposableConnection(tx, target)
    await tx`select pg_catalog.pg_advisory_xact_lock(198616, 3002)`
    const history = await tx`select id, name, sha256 from voxbazaar.schema_migrations order by id`
    if (pendingMigrations(migrations, [...history]).length) throw new Error('Seed requires the complete verified migration history')
    await writeSeedData(tx, accounts!)
  })
  return accounts // In-memory only; never logged.
  } finally { await sql.close({ timeout: 5 }) }
}
const textArray = (a: string[]) => '{' + a.map(s => '"' + String(s).replace(/["\\]/g, '') + '"').join(',') + '}'

/** Seed rows. Call ONLY inside the transaction opened by seedLocal(), after its disposable-target and history checks. */
export async function writeSeedData(tx: any, accounts: SeedAccount[]) {
  const [{ n }] = await tx`select count(*)::int as n from users`
  if (n !== 0) throw new Error('Seed refuses an existing account set; use a new disposable database')
  // Timeline: accounts, shops and verifications exist from the first catalog date; products keep their fixture dates;
  // demo orders and every later event happen at the seed transaction time (see demo-orders.ts).
  const catalogStart = (PRODUCTS as any[]).map(p => p.createdAt).sort()[0]
  for (const u of accounts) await tx`insert into users (id, email, password_hash, full_name, role, staff_role, shop_id, created_at)
    values (${u.id}, ${u.email}, ${await Bun.password.hash(u.password, { algorithm: 'argon2id' })}, ${u.fullName}, ${u.role}, ${u.staff}, ${u.shopId}, ${catalogStart})`
  for (const [i,c] of CATEGORIES.entries()) await tx`insert into categories (slug, name, image, position) values (${c.slug}, ${c.name}, ${c.image}, ${i})`
  for (const s of SHOPS as any[]) {
    await tx`insert into shops (id, slug, owner_id, name, tagline, story, category, city, state, brand_color, logo, cover, instagram, website, status, founding, featured, shipping, policies, created_at)
      values (${s.id}, ${s.slug}, ${s.ownerId}, ${s.name}, ${s.tagline}, ${s.story}, ${s.category}, ${s.city}, ${s.state}, ${s.brandColor}, ${s.logo}, ${s.cover},
        ${s.instagram || ''}, ${s.website || ''}, 'approved', ${!!s.founding}, ${!!s.founding}, ${s.shipping}, ${s.policies}, ${catalogStart})`
    await tx`insert into verifications (shop_id, status, data, submitted_at) values (${s.id}, 'verified', ${{ businessType: 'individual', homeBased: true }}, ${catalogStart})`
    await tx`insert into payout_accounts (shop_id, status) values (${s.id}, 'not_connected')`
  }
  for (const p of PRODUCTS as any[]) await tx`insert into products (id, slug, shop_id, title, category, description, materials, price_cents, sale_price_cents, stock, tags, images, video_url,
    variants, personalization, processing_days, weight_oz, dimensions, status, created_at, updated_at)
    values (${p.id}, ${p.slug}, ${p.shopId}, ${p.title}, ${p.category}, ${p.description || ''}, ${p.materials || ''}, ${p.priceCents}, ${p.salePriceCents ?? null},
      ${p.stock ?? null}, ${textArray(p.tags || [])}::text[], ${p.images || []}, ${p.videoUrl || ''}, ${p.variants ?? null}, ${p.personalization ?? null},
      ${p.processingDays ?? null}, ${p.weightOz ?? null}, ${p.dimensions || ''}, ${p.status}, ${p.createdAt}, ${p.createdAt})`
  // Demo orders: same rows the API writes at checkout and fulfilment, with fixed amounts. Every insert and status
  // change goes through the database rules (totals, derived order lines, transitions, refund cap), as vb_app at runtime.
  const actor = (who: string, kind: string, reason = '') => tx`select set_config('vbx.actor', ${who}, true), set_config('vbx.actor_type', ${kind}, true),
    set_config('vbx.reason', ${reason}, true)`
  const sellerEmail = new Map(accounts.filter(a => a.shopId).map(a => [a.shopId!, a.email]))
  const [{ at }] = await tx`select pg_catalog.to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at`
  const demo = buildDemoOrders(undefined, shopId => sellerEmail.get(shopId)!, at)
  for (const o of demo) {
    await tx`insert into orders (id, created_at, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment)
      values (${o.id}, ${o.createdAt}, ${o.buyerId}, ${o.email}, ${crypto.randomUUID()}, ${o.contact}, ${o.address},
        ${o.itemsCents}, ${o.shippingCents}, ${o.taxCents}, ${o.totalCents}, ${o.payment})`
    await actor(o.email, 'buyer', 'Checkout')
    for (const v of o.vendorOrders) await tx`insert into vendor_orders (id, created_at, order_id, shop_id, items, delivery, processing_days,
        subtotal_cents, shipping_cents, tax_cents, platform_fee_cents, payout_cents, status, history)
      values (${v.id}, ${o.createdAt}, ${o.id}, ${v.shopId}, ${v.items}, ${v.delivery}, ${v.processingDays}, ${v.subtotalCents}, ${v.shippingCents},
        ${v.taxCents}, ${v.platformFeeCents}, ${v.payoutCents}, ${v.initialStatus}, ${demoHistory(v, o.createdAt)})`
    await tx`insert into audit_log (actor, action) values (${o.email}, ${'Demo order ' + o.id + ' placed'})`
  }
  for (const [productId, delta] of demoStockChanges(demo))
    await tx`update products set stock = stock + ${delta}, updated_at = now() where id = ${productId} and stock is not null`
  for (const o of demo) for (const v of o.vendorOrders) {
    const statusRefunds = v.refunds.filter(r => r.withStatusChange), laterRefunds = v.refunds.filter(r => !r.withStatusChange)
    for (const [i, s] of v.steps.entries()) {
      if (i === v.steps.length - 1) for (const r of statusRefunds) await tx`insert into refunds (id, order_id, vendor_order_id, amount_cents, reason, actor, provider_ref, created_at)
        values (${r.id}, ${o.id}, ${v.id}, ${r.amountCents}, ${r.reason}, ${r.actor}, '', ${r.at})`
      await actor(s.actor, s.actorType, s.reason || '')
      await tx`update vendor_orders set status = ${s.to}, carrier = coalesce(${s.carrier ?? null}, carrier), tracking = coalesce(${s.tracking ?? null}, tracking) where id = ${v.id}`
    }
    for (const r of laterRefunds) await tx`insert into refunds (id, order_id, vendor_order_id, amount_cents, reason, actor, provider_ref, created_at)
      values (${r.id}, ${o.id}, ${v.id}, ${r.amountCents}, ${r.reason}, ${r.actor}, '', ${r.at})`
  }
  await tx`insert into audit_log (actor, action) values ('system', 'Synthetic local marketplace seeded')`
}
export async function main(args = process.argv.slice(2), e = process.env) {
  rejectReset(args)
  if (!args.includes('--apply')) {
    if (args.length && args.join(' ') !== '--dry-run') throw new Error('Use --dry-run or --apply --credentials-file=<absolute private path outside the repository>')
    console.log('OFFLINE SEED PLAN: Buyer A/B, synthetic sellers for existing catalog fixtures, Moderator, Support, Super Admin, ' + buildDemoOrders().length + ' demo orders. No passwords generated, DB imported or SQL executed.')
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
