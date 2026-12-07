// Homepage hero carousel: Marketplace Admin › Content management › Hero carousel (permission hero:manage) and the public
// homepage (/api/home → heroCarousel). Stored in the existing settings table (key "heroCarousel"), so no migration.
// Admins save a draft and publish it; every save sends back the version it was based on, so two admins can't overwrite
// each other's work unseen (409). Each save and publish is written to the audit log in the same transaction.
// Each slide is a photo with optional headline, description, button and focal point (packages/shared/src/hero-carousel.ts).
// Image files are uploaded with POST /api/media and never deleted here, so a removed image can't break a cached page.
import { HERO_CAROUSEL, HERO_CAROUSEL_DEFAULT, shownHeroSlides, type HeroSlide } from '@voxbazaar/shared'
import { Router, fail, invalid } from '../lib/http'
import { sql, audit, type Tx } from '../lib/db'
import { requirePermission } from '../lib/auth'
import { heroCarouselState, hasUnpublishedChanges, parseCarouselImages, type HeroCarouselState } from '../lib/hero-carousel'
import { mediaRules } from './site-images'

const KEY = 'heroCarousel'
const LOCK = 'voxbazaar.settings.heroCarousel'

async function readState(tx: Tx = sql): Promise<HeroCarouselState> {
  const [row] = await tx`select value from settings where key = ${KEY}`
  return heroCarouselState(row?.value)
}
const view = (s: HeroCarouselState) => ({ ...s, unpublishedChanges: hasUnpublishedChanges(s), limits: HERO_CAROUSEL })

/** The published, shown slides for the homepage (the built-in two until an admin publishes; never empty). */
export async function getPublishedHeroCarousel(tx: Tx = sql): Promise<HeroSlide[]> {
  const shown = shownHeroSlides((await readState(tx)).published)
  return shown.length ? shown : HERO_CAROUSEL_DEFAULT
}
const counted = (list: HeroSlide[]) => {
  const hidden = list.filter((i) => i.hidden).length
  return `${list.length} ${list.length === 1 ? 'slide' : 'slides'}${hidden ? `, ${hidden} hidden` : ''}`
}

/** Runs `change` on the current state under a lock, after checking the version the admin's screen was based on. */
async function update(version: unknown, change: (s: HeroCarouselState, now: string) => HeroCarouselState, describe: (s: HeroCarouselState) => string, actor: string) {
  if (!Number.isInteger(version) || (version as number) < 0) invalid([{ field: 'version', message: 'Reload the page, then try again.' }])
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${LOCK}))`
    const current = await readState(tx)
    if (current.version !== version) fail(409, 'CONFLICT', 'Someone else changed the hero carousel since you opened it. Reload the page to see their changes, then try again.')
    const next = { ...change(current, new Date().toISOString()), version: current.version + 1 }
    await tx`insert into settings (key, value) values (${KEY}, ${JSON.stringify(next)}::text::jsonb)
      on conflict (key) do update set value = excluded.value`
    await audit(actor, describe(next), tx)
    return view(next)
  })
}

export function heroCarouselRoutes(r: Router) {
  r.get('/api/admin/hero-carousel', async (ctx) => {
    await requirePermission(ctx, 'hero:manage')
    return view(await readState())
  })

  // "Save changes": the draft only. The homepage doesn't change until it is published.
  r.put('/api/admin/hero-carousel/draft', async (ctx) => {
    const me = await requirePermission(ctx, 'hero:manage')
    const b = ctx.body || {}
    const current = await readState()
    const { images, details } = parseCarouselImages(b.images, current, mediaRules())
    if (details.length) invalid(details)
    return update(b.version, (s, now) => ({ ...s, draft: images!, draftSavedAt: now }),
      (s) => `Hero carousel draft saved (${counted(s.draft)})`, me.email)
  })

  // "Publish changes": the saved draft becomes what the homepage shows.
  r.post('/api/admin/hero-carousel/publish', async (ctx) => {
    const me = await requirePermission(ctx, 'hero:manage')
    return update(ctx.body?.version, (s, now) => ({ ...s, published: s.draft, publishedAt: now }),
      (s) => `Hero carousel published (${counted(s.published)})`, me.email)
  })
}
