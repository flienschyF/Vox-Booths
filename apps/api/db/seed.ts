// Explicit local-only legacy-schema seed. No runtime env/db/auth imports occur before its guard.
import { assertLocalWriteTarget, recreateLocalTestDatabase, withLocalDatabaseWrite, LocalDatabaseWriteError, type LocalSqlFactory } from './local-write-safety'
import type { SecurityEnvironment } from '../src/lib/security-config'

export async function main(args = process.argv.slice(2), e: SecurityEnvironment = process.env, open?: LocalSqlFactory) {
  if (args.some(a => a !== '--reset') || args.length > 1) throw new LocalDatabaseWriteError('UNSUPPORTED_ARGUMENTS')
  const reset = args.includes('--reset')
  assertLocalWriteTarget(e, reset ? 'reset' : 'seed')
  if (reset) await recreateLocalTestDatabase(e, open)
  return await withLocalDatabaseWrite(e, 'seed', async connection => {
    if (reset) await connection.unsafe(await Bun.file(new URL('./schema.sql', import.meta.url)).text())
    const { CATEGORIES, SHOPS, PRODUCTS, SEED_USERS } = await import('./fixtures.js')
    const hashPassword = (password: string) => Bun.password.hash(password, { algorithm: 'argon2id' })
    const textArray = (a: string[]) => '{' + a.map((s) => '"' + String(s).replace(/["\\]/g, '') + '"').join(',') + '}'
    return await connection.begin(async (sql: any) => {
      const [{ n }] = await sql`select count(*)::int as n from users`
      if (n > 0) return { status: 'skipped' as const, users: 0 }
      const staffRole = (u: any) => (u.role === 'admin' ? 'super_admin' : null)
      const users = [
        ...SEED_USERS,
        { id: 'usr_support', email: 'support@voxbazaar.dev', password: 'Support12345', fullName: 'Support Team', role: 'admin', staff: 'support' },
        { id: 'usr_moderator', email: 'moderator@voxbazaar.dev', password: 'Moderator12345', fullName: 'Trust & Safety', role: 'admin', staff: 'moderator' },
      ]
      for (const u of users as any[]) {
        await sql`insert into users (id, email, password_hash, full_name, role, staff_role, shop_id)
          values (${u.id}, ${u.email}, ${await hashPassword(u.password)}, ${u.fullName}, ${u.role}, ${u.staff || staffRole(u)}, ${u.shopId || null})`
      }
      for (const [i, c] of CATEGORIES.entries()) await sql`insert into categories (slug, name, image, position) values (${c.slug}, ${c.name}, ${c.image}, ${i})`
      for (const s of SHOPS as any[]) {
        await sql`insert into shops (id, slug, owner_id, name, tagline, story, category, city, state, brand_color, logo, cover, instagram, website, status, founding, featured, shipping, policies)
          values (${s.id}, ${s.slug}, ${s.ownerId}, ${s.name}, ${s.tagline}, ${s.story}, ${s.category}, ${s.city}, ${s.state}, ${s.brandColor}, ${s.logo}, ${s.cover},
            ${s.instagram || ''}, ${s.website || ''}, 'approved', ${!!s.founding}, ${!!s.founding}, ${s.shipping}, ${s.policies})`
        await sql`insert into verifications (shop_id, status, data, submitted_at) values (${s.id}, 'verified', ${{ businessType: 'individual', homeBased: true }}, now())`
        await sql`insert into payout_accounts (shop_id, status) values (${s.id}, 'active')`
      }
      for (const p of PRODUCTS as any[]) {
        await sql`insert into products (id, slug, shop_id, title, category, description, materials, price_cents, sale_price_cents, stock, tags, images, video_url,
            variants, personalization, processing_days, weight_oz, dimensions, status, created_at, updated_at)
          values (${p.id}, ${p.slug}, ${p.shopId}, ${p.title}, ${p.category}, ${p.description || ''}, ${p.materials || ''}, ${p.priceCents}, ${p.salePriceCents ?? null},
            ${p.stock ?? null}, ${textArray(p.tags || [])}::text[], ${p.images || []}, ${p.videoUrl || ''}, ${p.variants ?? null}, ${p.personalization ?? null},
            ${p.processingDays ?? null}, ${p.weightOz ?? null}, ${p.dimensions || ''}, ${p.status}, ${p.createdAt}, ${p.createdAt})`
      }
      await sql`insert into audit_log (actor, action) values ('system', 'Marketplace seeded')`
      return { status: 'seeded' as const, users: users.length }
    })
  }, open)
}
if (import.meta.main) {
  try { const result = await main(); console.log(result.status === 'seeded' ? 'Local development seed completed.' : 'Existing users retained; seed skipped.') }
  catch { console.error('Local seed refused or failed. Review explicit local approvals and target; no credentials are logged.'); process.exitCode = 1 }
}
