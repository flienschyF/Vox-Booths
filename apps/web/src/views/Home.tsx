'use client'
import { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import { api } from '../api'
import { useResource } from '../lib/useResource'
import { ErrorState } from '../components/ui'
import { ProductGrid } from '../components/Cards'
import { getHomepageBazaarData, type HomepageBazaarData } from '../lib/mocks/bazaarDay'
import type { HomeCategory, HomeProduct, HomeShop } from '../home/types'
import { TopBar } from '../home/TopBar'
import { NextBazaarDayHero } from '../home/NextBazaarDayHero'
import { TrustBar } from '../home/TrustBar'
import { OpenNowRow } from '../home/OpenNowRow'
import { BazaarDaysMonth } from '../home/BazaarDaysMonth'
import { StoreHoursToday } from '../home/StoreHoursToday'
import { CategoryCircles } from '../home/CategoryCircles'
import { ProductCard } from '../home/ProductCard'
import { MakerCard } from '../home/MakerCard'
import { NewMakersRow } from '../home/NewMakersRow'
import { SellBand } from '../home/SellBand'
import { NewsletterBand } from '../home/NewsletterBand'
import { EmptyNote, HomeHeading, HomeSection, ScrollRow } from '../home/ui'

// Section order follows docs/DESIGN_BRIEF.md (Voxlumedia plan). Catalog data comes from the existing
// /api endpoints; Bazaar Day, live status and store hours come from getHomepageBazaarData() (mock until #118).

function Skeletons({ count, className = '' }: { count: number; className?: string }) {
  return <div aria-hidden="true" className={'grid grid-cols-2 gap-4 ' + className}>{Array.from({ length: count }, (_, i) => <div key={i}><div className="aspect-square animate-pulse rounded-2xl bg-line-warm motion-reduce:animate-none" /><div className="mt-3 h-3 w-4/5 rounded bg-line-warm" /></div>)}</div>
}

const isThisMonth = (iso?: string, now = new Date()) => { if (!iso) return false; const d = new Date(iso); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() }

export function Home() {
  const categories = useResource<HomeCategory[]>(() => api.catalog.categories(), [])
  const home = useResource<any>(() => api.catalog.home(), [])
  const fresh = useResource<{ items: HomeProduct[] }>(() => api.catalog.products({ sort: 'newest', limit: 48 }), [])
  const allShops = useResource<HomeShop[]>(() => api.catalog.shops({}), [])
  const bazaar = useResource<HomepageBazaarData>(() => getHomepageBazaarData(), [])
  const banner = home.data?.banner

  const shops = useMemo(() => {
    const m = new Map<string, HomeShop>()
    for (const s of [...(allShops.data || []), ...(home.data?.featuredShops || [])]) m.set(s.slug, s)
    return m
  }, [allShops.data, home.data])
  const b = bazaar.data
  const liveSlugs = useMemo(() => new Set([...(b?.liveBooths || []).map((x) => x.shopSlug), ...(b?.storeHoursToday || []).filter((h) => h.liveNow).map((h) => h.shopSlug)]), [b])
  const hoursBySlug = useMemo(() => new Map((b?.storeHoursToday || []).map((h) => [h.shopSlug, h])), [b])

  const products: HomeProduct[] = fresh.data?.items || []
  const featured: HomeProduct[] = home.data?.featuredProducts || []
  const freshList = (featured.length ? featured : products).slice(0, 8)
  const byShop = useMemo(() => { const m = new Map<string, HomeProduct[]>(); for (const p of products) if (p.shop) m.set(p.shop.slug, [...(m.get(p.shop.slug) || []), p]); return m }, [products])
  const makers: HomeShop[] = (home.data?.featuredShops || []).slice(0, 3)
  const newMakers = (allShops.data || []).filter((s) => isThisMonth(s.createdAt)).sort((a, c) => String(c.createdAt).localeCompare(String(a.createdAt))).slice(0, 10)

  const loadError = categories.error || home.error || (fresh.error && !featured.length ? fresh.error : null)
  const retryFailed = () => { for (const r of [categories, fresh, home, allShops]) if (r.error) r.reload() }
  const heroShop = b?.heroMaker ? shops.get(b.heroMaker.shopSlug) : undefined

  return <>
    <TopBar />
    {banner?.enabled && banner.title && <div className="vb-home-banner"><div className="vb-container"><b>{banner.title}</b>{banner.body && <span>{banner.body}</span>}{banner.linkUrl && <a href={banner.linkUrl}>{banner.linkText || 'Learn more'} <ArrowRight size={15} /></a>}</div></div>}

    <NextBazaarDayHero event={b?.nextEvent ?? null} heroMaker={b?.heroMaker ?? null} makerShop={heroShop} makerLive={!!heroShop && liveSlugs.has(heroShop.slug)} />
    <TrustBar />

    {b && <OpenNowRow booths={b.liveBooths} shops={shops} />}

    <div className="bg-cream/60">
      <HomeSection label="This month's Bazaar Days">
        <HomeHeading title="This month's Bazaar Days" body="Makers open their booths together for one day. Walk in, ask questions, shop live." />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {b ? <BazaarDaysMonth events={b.monthEvents} /> : <Skeletons count={2} />}
          {b && <StoreHoursToday hours={b.storeHoursToday} shops={shops} />}
        </div>
      </HomeSection>
    </div>

    {loadError ? <HomeSection><ErrorState error={loadError} onRetry={retryFailed} /></HomeSection> : <>
      <HomeSection label="Shop by category">
        <HomeHeading title="Shop by category" link="/products" linkText="Shop All" />
        {categories.data ? (categories.data.length ? <CategoryCircles categories={categories.data} /> : <EmptyNote>Categories are on their way.</EmptyNote>) : <Skeletons count={4} className="md:grid-cols-6" />}
      </HomeSection>

      <HomeSection label="Fresh from the makers" className="pt-0 md:pt-0">
        <HomeHeading title="Fresh from the makers" body="Recently listed by independent makers." link="/products" linkText="Shop All" />
        {fresh.loading && !featured.length ? <Skeletons count={8} className="md:grid-cols-4" />
          : freshList.length ? <ProductGrid className="gap-y-8 md:grid-cols-3 lg:grid-cols-4">{freshList.map((p, i) => <li key={p.id}><ProductCard product={p} eager={i < 2} live={!!p.shop && liveSlugs.has(p.shop.slug)} /></li>)}</ProductGrid>
          : <EmptyNote>New pieces are on their way. Check back soon.</EmptyNote>}
      </HomeSection>

      <HomeSection label="Meet the Makers" className="pt-0 md:pt-0">
        <HomeHeading title="Meet the Makers" body="The people behind every booth." link="/makers" linkText="All makers" />
        {home.loading ? <Skeletons count={3} className="md:grid-cols-3" /> : makers.length
          ? <ScrollRow label="Featured makers" className="md:grid md:grid-cols-3 md:gap-5">{makers.map((s) => <li key={s.slug} className="w-[82%] shrink-0 snap-start md:w-auto">
              <MakerCard shop={s} live={liveSlugs.has(s.slug)} opensLabel={hoursBySlug.get(s.slug)?.opensLabel} products={byShop.get(s.slug) || []} />
            </li>)}</ScrollRow>
          : <EmptyNote>Makers will be featured here soon.</EmptyNote>}
      </HomeSection>

      {newMakers.length > 0 && <HomeSection label="New makers this month" className="pt-0 md:pt-0">
        <HomeHeading title="New makers this month" link="/makers" linkText="All makers" />
        <NewMakersRow shops={newMakers} />
      </HomeSection>}
    </>}

    <SellBand />
    <NewsletterBand />
  </>
}
