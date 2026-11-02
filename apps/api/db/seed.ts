// Seeds a fresh database with launch categories, 8 US maker shops, ~30 products and dev accounts.
// Usage: bun run db:seed            (refuses to run if users already exist)
//        bun run db:seed --reset    (DROPS ALL DATA first — never on production)
import { sql, textArray } from '../src/lib/db'
import { hashPassword } from '../src/lib/auth'
import { CATEGORIES, SHOPS, PRODUCTS, SEED_USERS } from './fixtures.js'

const reset = process.argv.includes('--reset')
if (reset) {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to reset a production database')
  await sql.unsafe(`drop schema public cascade; create schema public;`)
  await sql.unsafe(await Bun.file(new URL('./schema.sql', import.meta.url)).text())
}
const [{ n }] = await sql`select count(*)::int as n from users`
if (n > 0) { console.log('Database already has users; skipping seed. Use --reset to start over (dev only).'); process.exit(0) }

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
console.log(`Seeded ${users.length} users, ${SHOPS.length} shops, ${PRODUCTS.length} products.`)
process.exit(0)
