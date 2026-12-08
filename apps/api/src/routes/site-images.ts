// Marketplace Admin image management (no source-code change needed to replace a website image).
//  - Site image slots (site logo, home banner and tile): stored in the existing settings table under one key, `siteImages`,
//    as { [slotKey]: SiteImage }. Only replaced slots are stored; removing one brings back the built-in default.
//  - Listing photos and shop logos/covers: the existing products.images and shops.logo/cover columns.
//  Category tiles keep using PATCH /api/admin/categories/:slug (now validated the same way).
// Files are never deleted here. Every upload has its own name (POST /api/media), so a replaced or removed image can
// still be referenced elsewhere (order history, another listing, a cached page) without breaking, and a new image
// never shows an old cached copy.
import { SITE_IMAGE_SLOTS, siteImageSlot, type SiteImage } from '@voxbazaar/shared'
import { Router, fail, invalid, notFound } from '../lib/http'
import { sql, audit, type Tx } from '../lib/db'
import { requirePermission } from '../lib/auth'
import { toProduct, toShop } from '../lib/catalog'
import { env } from '../lib/env'
import { parseListingImages, parseOptionalImage, parseSiteImage } from '../lib/site-images'

const API_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
export const mediaRules = () => ({ publicUrl: env.publicUrl, s3PublicBaseUrl: env.s3?.publicBaseUrl, allowlist: env.mediaUrlAllowlist })

/** Replaced slots only, keyed by slot. Unknown keys (a slot removed from the registry) are left out. */
export async function getSiteImages(tx: Tx = sql): Promise<Record<string, SiteImage>> {
  const [row] = await tx`select value from settings where key = 'siteImages'`
  const stored = row?.value && typeof row.value === 'object' ? row.value : {}
  return Object.fromEntries(SITE_IMAGE_SLOTS.filter((s) => stored[s.key]?.url).map((s) => [s.key, stored[s.key]]))
}

const slotView = (images: Record<string, SiteImage>) => (s: (typeof SITE_IMAGE_SLOTS)[number]) => ({
  key: s.key, section: s.section, label: s.label, description: s.description, aspect: s.aspect, aspectLabel: s.aspectLabel,
  minWidth: s.minWidth, variantWidths: s.variantWidths, fallback: s.fallback, image: images[s.key] || null,
})

export function siteImageRoutes(r: Router) {
  // Public: the replaced slots, for pages other than the homepage (the store header reads the site logo from here).
  // Marketplace Admin can change them at any time, so browsers and CDNs must check back on every load.
  r.get('/api/site-images', async (ctx) => {
    ctx.cacheControl = 'no-cache'
    return { images: await getSiteImages() }
  })

  // ---------- Site image slots ----------
  r.get('/api/admin/site-images', async (ctx) => {
    await requirePermission(ctx, 'settings:manage')
    return SITE_IMAGE_SLOTS.map(slotView(await getSiteImages()))
  })

  r.put('/api/admin/site-images/:key', async (ctx) => {
    const me = await requirePermission(ctx, 'settings:manage')
    const slot = siteImageSlot(ctx.params.key)
    if (!slot) notFound('Image slot')
    const { image, details } = parseSiteImage(slot!.key, ctx.body, mediaRules())
    if (details.length) invalid(details)
    // One statement: two admins saving different slots at the same time both keep their change.
    await sql`insert into settings (key, value) values ('siteImages', jsonb_build_object(${slot!.key}::text, ${JSON.stringify(image)}::text::jsonb))
      on conflict (key) do update set value = settings.value || excluded.value`
    await audit(me.email, `Site image replaced: ${slot!.section} › ${slot!.label}`)
    return slotView(await getSiteImages())(slot!)
  })

  r.delete('/api/admin/site-images/:key', async (ctx) => {
    const me = await requirePermission(ctx, 'settings:manage')
    const slot = siteImageSlot(ctx.params.key)
    if (!slot) notFound('Image slot')
    await sql`update settings set value = value - ${slot!.key}::text where key = 'siteImages'`
    await audit(me.email, `Site image reset to default: ${slot!.section} › ${slot!.label}`)
    return slotView(await getSiteImages())(slot!)
  })

  // ---------- Listing photos ----------
  // Same optimistic check as the seller's own edit: send the updatedAt the photos were based on, so a seller's change in
  // between is never overwritten. Saving bumps updatedAt, so a seller editing the same listing reloads before saving.
  r.put('/api/admin/products/:id/images', async (ctx) => {
    const me = await requirePermission(ctx, 'products:moderate')
    const b = ctx.body || {}
    const [p] = await sql`select * from products where id = ${ctx.params.id}`
    if (!p) notFound('Product')
    const expected = typeof b.updatedAt === 'string' && API_TIMESTAMP.test(b.updatedAt) ? new Date(b.updatedAt) : null
    if (!expected) invalid([{ field: 'updatedAt', message: 'Reload the listing, then save again.' }])
    const { images, details } = parseListingImages(b.images, p.images, mediaRules())
    if (details.length) invalid(details)
    const [row] = await sql`update products set images = ${images}, updated_at = now()
      where id = ${p.id} and date_trunc('milliseconds', updated_at) = ${expected} returning *`
    if (!row) fail(409, 'CONFLICT', 'The seller changed this listing since you opened it. Reload it and try again.')
    await audit(me.email, `Listing photos updated: ${p.title} (${images.length} ${images.length === 1 ? 'photo' : 'photos'})`)
    return toProduct(row)
  })

  // ---------- Shop logo and cover ----------
  r.put('/api/admin/shops/:id/images', async (ctx) => {
    const me = await requirePermission(ctx, 'sellers:review')
    const b = ctx.body || {}
    const [s] = await sql`select * from shops where id = ${ctx.params.id}`
    if (!s) notFound('Shop')
    const logo = parseOptionalImage('logo', b.logo, s.logo, mediaRules()), cover = parseOptionalImage('cover', b.cover, s.cover, mediaRules())
    if (logo.details.length || cover.details.length) invalid([...logo.details, ...cover.details])
    const [row] = await sql`update shops set logo = ${logo.value ?? s.logo}, cover = ${cover.value ?? s.cover} where id = ${s.id} returning *`
    const changed = [logo.value !== undefined && 'logo', cover.value !== undefined && 'cover'].filter(Boolean).join(' and ')
    await audit(me.email, `Shop ${changed || 'images'} updated: ${s.name}`)
    return toShop(row)
  })
}
