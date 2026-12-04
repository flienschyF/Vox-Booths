// Homepage hero slides: Marketplace Admin › Homepage hero (permission hero:manage) and the public homepage (/api/home).
// Stored in voxbazaar.hero_slides (draft migration 0017, docs/database/proposals/hero-slides/). Until the DB team has
// applied it, the table does not exist: the homepage gets no slides and keeps its current hero, the admin list says the
// update is pending, and every admin write answers 503 HERO_SLIDES_NOT_READY. No other route depends on the table.
// Every change is written to the audit log in the same transaction. Image files are never deleted.
import { HERO_SLIDE_LIMITS as L, type HeroSlide } from '@voxbazaar/shared'
import { Router, ApiError, fail, invalid, notFound } from '../lib/http'
import { sql, uid, audit, type Tx } from '../lib/db'
import { requirePermission } from '../lib/auth'
import { databaseSqlState } from '../lib/database-errors'
import { parseHeroSlide, parseSlideOrder, toHeroSlide, type HeroSlideRow } from '../lib/hero-slides'
import { mediaRules } from './site-images'

const API_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const LOCK = 'voxbazaar.hero_slides'
const notReady = () => new ApiError(503, 'HERO_SLIDES_NOT_READY', 'Homepage hero slides need a database update (migration 0017) that hasn’t been applied yet. The homepage keeps its current hero until then.')
/** 42P01 undefined_table: migration 0017 is not applied here yet. */
const tableMissing = (e: unknown) => databaseSqlState(e) === '42P01'
async function withTable<T>(work: () => Promise<T>): Promise<T> {
  try { return await work() } catch (e) { if (tableMissing(e)) throw notReady(); throw e }
}
const one = (title: string) => `“${title}”`

/** Active slides for the homepage, in order. Empty when there are none or the table doesn't exist yet. */
export async function getLiveHeroSlides(tx: Tx = sql): Promise<HeroSlide[]> {
  try {
    return (await tx`select * from hero_slides where active order by position, created_at limit ${L.maxActive}`).map(toHeroSlide)
  } catch (e) {
    if (tableMissing(e)) return []
    throw e
  }
}

export function heroSlideRoutes(r: Router) {
  r.get('/api/admin/hero-slides', async (ctx) => {
    await requirePermission(ctx, 'hero:manage')
    try {
      const slides = (await sql`select * from hero_slides order by position, created_at`).map(toHeroSlide)
      return { ready: true, slides, limits: L }
    } catch (e) {
      if (tableMissing(e)) return { ready: false, slides: [], limits: L }
      throw e
    }
  })

  r.post('/api/admin/hero-slides', async (ctx) => {
    const me = await requirePermission(ctx, 'hero:manage')
    const { row, details } = parseHeroSlide(ctx.body, null, mediaRules())
    if (details.length) invalid(details)
    return withTable(() => sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${LOCK}))`
      const [count] = await tx`select count(*)::int as total, count(*) filter (where active)::int as live, coalesce(max(position), -1)::int + 1 as next from hero_slides`
      if (count.total >= L.maxSlides) fail(409, 'CONFLICT', `There can be up to ${L.maxSlides} slides. Delete one you no longer need first.`)
      if (row!.active && count.live >= L.maxActive) fail(409, 'CONFLICT', `Up to ${L.maxActive} slides can be shown at once. Hide one first, or save this one hidden.`)
      const v = row!
      const [created] = await tx`insert into hero_slides (id, position, active, image_url, image_width, image_height, image_variants, image_alt, label, title, body, button_label, button_url)
        values (${uid('hsl')}, ${count.next}, ${v.active}, ${v.image_url}, ${v.image_width}, ${v.image_height}, ${v.image_variants}, ${v.image_alt}, ${v.label}, ${v.title}, ${v.body}, ${v.button_label}, ${v.button_url})
        returning *`
      await audit(me.email, `Hero slide added${v.active ? ' and shown' : ' (hidden)'}: ${one(v.title)}`, tx)
      return toHeroSlide(created)
    }))
  })

  // Edit any fields, show or hide. Send back the updatedAt the edit was based on: a change by someone else in between is
  // refused (409) rather than overwritten.
  r.patch('/api/admin/hero-slides/:id', async (ctx) => {
    const me = await requirePermission(ctx, 'hero:manage')
    const b = ctx.body || {}
    const expected = typeof b.updatedAt === 'string' && API_TIMESTAMP.test(b.updatedAt) ? new Date(b.updatedAt) : null
    if (!expected) invalid([{ field: 'updatedAt', message: 'Reload the page, then save again.' }])
    return withTable(() => sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${LOCK}))`
      const [current] = await tx`select * from hero_slides where id = ${ctx.params.id}`
      if (!current) notFound('Slide')
      const { row, details } = parseHeroSlide(b, current as HeroSlideRow, mediaRules())
      if (details.length) invalid(details)
      const v = row!
      if (v.active && !current.active) {
        const [{ live }] = await tx`select count(*)::int as live from hero_slides where active`
        if (live >= L.maxActive) fail(409, 'CONFLICT', `Up to ${L.maxActive} slides can be shown at once. Hide another slide first.`)
      }
      const [updated] = await tx`update hero_slides set active = ${v.active}, image_url = ${v.image_url}, image_width = ${v.image_width}, image_height = ${v.image_height},
          image_variants = ${v.image_variants}, image_alt = ${v.image_alt}, label = ${v.label}, title = ${v.title}, body = ${v.body},
          button_label = ${v.button_label}, button_url = ${v.button_url}, updated_at = now()
        where id = ${current.id} and date_trunc('milliseconds', updated_at) = ${expected} returning *`
      if (!updated) fail(409, 'CONFLICT', 'Someone else changed this slide since you opened it. Reload the page and try again.')
      const what = v.active !== current.active ? (v.active ? 'shown' : 'hidden') : 'edited'
      await audit(me.email, `Hero slide ${what}: ${one(v.title)}${v.image_url !== current.image_url ? ' (new image)' : ''}`, tx)
      return toHeroSlide(updated)
    }))
  })

  r.delete('/api/admin/hero-slides/:id', async (ctx) => {
    const me = await requirePermission(ctx, 'hero:manage')
    return withTable(() => sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${LOCK}))`
      const [gone] = await tx`delete from hero_slides where id = ${ctx.params.id} returning title, active`
      if (!gone) notFound('Slide')
      await audit(me.email, `Hero slide deleted${gone.active ? ' (was shown)' : ''}: ${one(gone.title)}`, tx)
      return { deleted: true }
    }))
  })

  // The full new order: every slide id exactly once, first shown first.
  r.put('/api/admin/hero-slides/order', async (ctx) => {
    const me = await requirePermission(ctx, 'hero:manage')
    return withTable(() => sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${LOCK}))`
      const existing = (await tx`select id from hero_slides`).map((x: any) => x.id as string)
      const { ids, details } = parseSlideOrder(ctx.body?.ids, existing)
      if (details.length) invalid(details)
      for (const [i, id] of ids!.entries()) await tx`update hero_slides set position = ${i} where id = ${id}`
      await audit(me.email, 'Hero slides reordered', tx)
      return (await tx`select * from hero_slides order by position, created_at`).map(toHeroSlide)
    }))
  })
}
