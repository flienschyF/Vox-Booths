'use client'
import { useState } from 'react'
import { ArrowLeft, Camera, Globe2, MapPin, MessageCircle, Package, ShieldCheck, Store, Truck } from 'lucide-react'
import { api } from '../api'
import { useResource } from '../lib/useResource'
import { Media, ProductCard, ShopCard } from '../components/Cards'
import { PageIntro } from '../components/Layout'
import { Async, EmptyState, LoadingGrid } from '../components/ui'
import { AskMaker, ReportLink } from './Product'
import { Stars, ReviewList, VerifiedBadge } from '../components/Reviews'
import { formatCents, processingLabel } from '../lib/format'
import { href, navigate, withQuery } from '../lib/router'
import { US_STATES } from '@voxbazaar/shared'

const safeLink = (v) => { try { const u = new URL(String(v || '')); return ['http:', 'https:'].includes(u.protocol) ? u.href : null } catch { return null } }

export function ShopPage({ slug, initial }) {
  const res = useResource(() => (initial ? Promise.resolve(initial) : api.catalog.shop(slug)), [slug])
  return <Async resource={res} errorTitle="This shop isn’t available">{(d) => <ShopView key={d.shop.id} {...d} />}</Async>
}

function ShopView({ shop, products, reviews = [] }) {
  const [collection, setCollection] = useState('all')
  const [contact, setContact] = useState(false)
  const collections = [...new Set(products.map((p) => p.category))]
  const labels = { 'home-living': 'Home & Living', 'kitchen-dining': 'Kitchen & Dining', 'jewelry-accessories': 'Jewelry & Accessories', 'art-decor': 'Art & Decor' }
  const extra = products.some((p) => p.personalization) ? ['personalized'] : []
  const visible = collection === 'all' ? products : collection === 'personalized' ? products.filter((p) => p.personalization) : products.filter((p) => p.category === collection)
  const site = safeLink(shop.website), insta = safeLink(shop.instagram)
  const s = shop.shipping

  return <div className="vb-container vb-page vb-bpv-public" style={{ '--vb-bpv-accent': shop.brandColor }}>
    <div className="vb-bpv-breadcrumb"><a href={href('/makers')}><ArrowLeft size={15} /> Meet the Makers</a><span>/</span><span>{shop.name}</span></div>
    <div className="vb-bpv-banner"><Media src={shop.cover} alt={`${shop.name} storefront`} eager /><div className="vb-bpv-banner-shade" /></div>
    <div className="vb-bpv-public-brand">
      {shop.logo ? <img className="vb-bpv-avatar" src={shop.logo} alt={`${shop.name} logo`} /> : <span className="vb-bpv-avatar vb-bpv-avatar-initial" aria-hidden="true">{shop.name[0]}</span>}
      <div className="vb-bpv-headline">
        <span className="vb-bpv-kicker"><Store size={14} /> {shop.founding ? 'FOUNDING MAKER' : 'INDEPENDENT MAKER'}</span>
        <h1>{shop.name}</h1>
        <p>{shop.tagline}</p>
        <div className="vb-shop-trust">{shop.verified && <VerifiedBadge />}{shop.ratingCount > 0 && <Stars value={shop.ratingAvg} count={shop.ratingCount} />}</div>
        <div className="vb-bpv-meta"><span><MapPin size={14} />{shop.city}, {shop.stateName}</span><span>{shop.category}</span><span>voxbazaar.com/shop/{shop.slug}</span></div>
      </div>
      <div className="vb-bpv-public-actions">
        <button type="button" className="vb-bpv-primary" onClick={() => setContact(!contact)}><MessageCircle size={16} /> Message the maker</button>
        {site && <a className="vb-bpv-secondary" href={site} target="_blank" rel="noopener noreferrer"><Globe2 size={16} /> Website</a>}
        {insta && <a className="vb-bpv-secondary" href={insta} target="_blank" rel="noopener noreferrer"><Camera size={16} /> Instagram</a>}
      </div>
    </div>
    {contact && <div className="vb-shop-contact"><AskMaker shop={shop} prefill="" /></div>}

    <div className="vb-bpv-public-layout">
      <div className="vb-bpv-public-main">
        <section className="vb-bpv-public-section">
          <div className="vb-bpv-section-head"><div><span className="vb-bpv-kicker">THE COLLECTION</span><h2>Shop {shop.name}</h2></div><span className="vb-bpv-count">{products.length} items</span></div>
          <div className="vb-bpv-filters">
            <button type="button" className={collection === 'all' ? 'active' : ''} onClick={() => setCollection('all')}>All items</button>
            {[...collections, ...extra].map((c) => <button type="button" key={c} className={collection === c ? 'active' : ''} onClick={() => setCollection(c)}>{c === 'personalized' ? 'Personalized' : labels[c] || c}</button>)}
          </div>
          {visible.length ? <div className="vb-product-grid vb-product-grid-3">{visible.map((p) => <ProductCard key={p.id} product={p} />)}</div>
            : <div className="vb-bpv-empty"><Package size={21} /><p>No items in this collection yet.</p></div>}
        </section>
        <section className="vb-bpv-public-section vb-reviews" id="reviews">
          <div className="vb-bpv-section-head"><div><span className="vb-bpv-kicker">VERIFIED PURCHASES</span><h2>Reviews{shop.ratingCount ? ` (${shop.ratingCount})` : ''}</h2></div></div>
          <ReviewList reviews={reviews} showProduct empty={`${shop.name} is new on VoxBazaar. Reviews appear after buyers receive their orders.`} />
        </section>
      </div>
      <aside className="vb-bpv-public-sidebar">
        <section className="vb-bpv-info"><span className="vb-bpv-kicker">BEHIND THE BRAND</span><h2>About the maker</h2><p>{shop.story || `${shop.name} is an independent maker in ${shop.city}, ${shop.stateName || shop.state}. Use “Message the maker” to ask about their work.`}</p></section>
        <section className="vb-bpv-info"><span className="vb-bpv-kicker">ORDER WITH CONFIDENCE</span><h2>Booth policies</h2>
          <div className="vb-bpv-info-line"><Package size={18} /><span><b>Ready to ship</b>{processingLabel(s.processingDays)}</span></div>
          <div className="vb-bpv-info-line"><Truck size={18} /><span><b>Shipping from {shop.city}, {shop.state}</b>{s.flatRateCents === 0 ? 'Free shipping' : `${formatCents(s.flatRateCents)} per order${s.freeOverCents != null ? `, free over ${formatCents(s.freeOverCents)}` : ''}`}</span></div>
          <div className="vb-bpv-info-line"><MapPin size={18} /><span><b>Local pickup</b>{s.pickup ? `Free pickup in ${shop.city}` : 'Not offered'}</span></div>
          <div className="vb-bpv-info-line"><ShieldCheck size={18} /><span><b>Returns</b>{shop.policies?.returns}</span></div>
        </section>
        <p className="vb-bpv-disclaimer">Location is shown at city level to protect home-based sellers. Purchases are covered by the <a href={href('/help/buyer-promise')}>VoxBazaar Buyer Promise</a>. <ReportLink targetType="shop" targetId={shop.id} /></p>
      </aside>
    </div>
  </div>
}

export function Makers({ params }) {
  const state = params.get('state') || ''
  const res = useResource(() => api.catalog.shops({ state }), [state])
  return <div className="vb-container vb-page">
    <PageIntro eyebrow="Meet the Makers" title="Every maker has a story." description="Meet the people behind the products and discover the creativity behind every shop." />
    <div className="vb-results-line"><span>{res.data ? `${res.data.length} independent shops` : ' '}</span>
      <label>State <select value={state} onChange={(e) => navigate(withQuery('/makers', { state: e.target.value }), { replace: true })}><option value="">All states</option>{Object.entries(US_STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label></div>
    {res.loading ? <LoadingGrid count={6} /> : res.data?.length ? <div className="vb-booth-grid">{res.data.map((s) => <ShopCard key={s.id} shop={s} />)}</div>
      : <EmptyState icon={Store} title="No makers here yet" body="Try another state, or open the first shop in this area." action={<a className="vb-button" href={href('/sell')}>Open Your Shop</a>} />}
  </div>
}

export function Local({ params }) {
  const state = params.get('state') || 'VA'
  const shops = useResource(() => api.catalog.shops({ state }), [state])
  const products = useResource(() => api.catalog.products({ state, limit: 8 }), [state])
  return <div className="vb-container vb-page">
    <PageIntro eyebrow="Shop Local Makers" title={`Handmade in ${US_STATES[state]}`} description="Discover independent businesses in your state. Order online, or pick up in person where the maker offers local pickup.">
      <label className="vb-local-sentence"><MapPin size={18} /> Showing makers in
        <select value={state} onChange={(e) => navigate('/local?state=' + e.target.value, { replace: true })} aria-label="Choose a state">{Object.entries(US_STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
      </label>
    </PageIntro>
    <section className="vb-section"><h2 className="vb-subhead">Shops in {US_STATES[state]}</h2>
      {shops.loading ? <LoadingGrid count={3} /> : shops.data?.length ? <div className="vb-booth-grid">{shops.data.map((s) => <ShopCard key={s.id} shop={s} />)}</div>
        : <EmptyState icon={Store} title={`No makers in ${US_STATES[state]} yet`} body="VoxBazaar is launching in Northern Virginia first, then expanding state by state." action={<a className="vb-button" href={href('/sell')}>Open the first shop here</a>} />}
    </section>
    {products.data?.items?.length > 0 && <section className="vb-section"><h2 className="vb-subhead">Made in {US_STATES[state]}</h2><div className="vb-product-grid">{products.data.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      <p><a className="vb-text-link" href={href('/products?state=' + state)}>See all items from {US_STATES[state]}</a></p></section>}
  </div>
}
