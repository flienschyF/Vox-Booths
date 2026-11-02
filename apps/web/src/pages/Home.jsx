'use client'
import { useState } from 'react'
import { ArrowRight, BadgeCheck, MapPin, Search, Store } from 'lucide-react'
import { api } from '../api'
import { useResource } from '../lib/useResource'
import { Media, ProductCard, ShopCard } from '../components/Cards'
import { SectionHeading } from '../components/Layout'
import { LoadingGrid } from '../components/ui'
import { href, navigate } from '../lib/router'
import { US_STATES } from '@voxbazaar/shared'
import stitch from '../data/stitchImages.json'

export function Home() {
  const [q, setQ] = useState('')
  const [state, setState] = useState('VA')
  const categories = useResource(() => api.catalog.categories(), [])
  const fresh = useResource(() => api.catalog.products({ sort: 'newest', limit: 8 }), [])
  const home = useResource(() => api.catalog.home(), [])
  const banner = home.data?.banner
  const local = useResource(() => api.catalog.shops({ state }), [state])

  return <>
    {banner?.enabled && banner.title && <div className="vb-home-banner"><div className="vb-container"><b>{banner.title}</b>{banner.body && <span>{banner.body}</span>}{banner.linkUrl && <a href={banner.linkUrl}>{banner.linkText || 'Learn more'} <ArrowRight size={15} /></a>}</div></div>}
    <section className="vb-container vb-hero">
      <div className="vb-hero-copy">
        <span className="vb-eyebrow">Independent makers across the U.S.</span>
        <h1>Discover something <em>made different.</em></h1>
        <p>Shop unique handmade products and support independent makers and small businesses. Every shop is run by the person who makes the goods.</p>
        <form className="vb-search-big vb-hero-search" role="search" onSubmit={(e) => { e.preventDefault(); navigate('/products?q=' + encodeURIComponent(q.trim())) }}>
          <Search size={20} aria-hidden="true" />
          <label className="vb-sr-only" htmlFor="hero-search">Search handmade products, gifts and makers</label>
          <input id="hero-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search handmade products, gifts, makers…" />
          <button className="vb-button" type="submit">Search</button>
        </form>
        <div className="vb-hero-actions">
          <a href={href('/products')} className="vb-button">Shop Products <ArrowRight size={18} /></a>
          <a href={href('/sell')} className="vb-button-quiet">Open Your Shop <ArrowRight size={18} /></a>
        </div>
      </div>
      <div className="vb-hero-visual">
        <Media eager src={stitch.desktopHome[0]} alt="An independent maker at work in their studio" />
        <div className="vb-hero-image-caption"><span>MEET THE MAKERS</span><b>Every maker has a story.</b></div>
      </div>
    </section>

    <section className="vb-container vb-section">
      <SectionHeading eyebrow="Shop by category" title="Find your kind of handmade" link="/products" linkText="Shop All" />
      <div className="vb-categories vb-home-categories">{(categories.data || []).map((c) =>
        <a className="vb-category" href={href('/products?category=' + c.slug)} key={c.slug}><Media src={c.image} alt={c.name} /><strong>{c.name}</strong><small>{c.productCount} items</small></a>)}
        <a className="vb-category" href={href('/products?tags=personalized')}><Media src={stitch.desktopDetail?.[10]} alt="Personalized gifts" /><strong>Personalized Gifts</strong><small>Names, initials and dates</small></a>
      </div>
    </section>

    <section className="vb-container vb-section">
      {home.data?.featuredProducts?.length
        ? <><SectionHeading eyebrow="Picked by our team" title="Featured finds" body="Handmade pieces we love this week." link="/products" linkText="Shop All" />
          <div className="vb-product-grid">{home.data.featuredProducts.slice(0, 8).map((p) => <ProductCard product={p} key={p.id} />)}</div></>
        : <><SectionHeading eyebrow="Fresh from the studio" title="New arrivals" body="Recently listed by independent makers." link="/products" linkText="Shop All" />
          {fresh.loading ? <LoadingGrid count={8} /> : <div className="vb-product-grid">{(fresh.data?.items || []).map((p) => <ProductCard product={p} key={p.id} />)}</div>}</>}
    </section>

    <section className="vb-container vb-section">
      <SectionHeading eyebrow="Meet the Makers" title="Every maker has a story." body="Meet the people behind the products and discover the creativity behind every shop." link="/makers" linkText="All makers" />
      {home.loading ? <LoadingGrid count={3} /> : <div className="vb-booth-grid">{(home.data?.featuredShops || []).slice(0, 3).map((s) => <ShopCard shop={s} key={s.id} />)}</div>}
    </section>

    <section className="vb-container vb-section vb-local-band">
      <div className="vb-section-head">
        <div>
          <span className="vb-eyebrow">Shop Local Makers</span>
          <h2>Independent businesses near you</h2>
          <label className="vb-local-sentence"><MapPin size={18} aria-hidden="true" /> Showing makers in
            <select value={state} onChange={(e) => setState(e.target.value)} aria-label="Choose a state">{Object.entries(US_STATES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>
          </label>
        </div>
        <a className="vb-text-link" href={href('/local?state=' + state)}>All local makers <ArrowRight size={17} /></a>
      </div>
      {local.loading ? <LoadingGrid count={3} /> : (local.data || []).length
        ? <div className="vb-booth-grid">{local.data.slice(0, 3).map((s) => <ShopCard shop={s} key={s.id} />)}</div>
        : <p className="vb-empty-inline">No makers in {US_STATES[state]} yet. <a href={href('/sell')}>Are you one? Open your shop.</a></p>}
    </section>

    <section className="vb-container vb-maker-banner" id="founding">
      <div>
        <span className="vb-eyebrow">For makers and small businesses</span>
        <h2>Have something special to sell?</h2>
        <p>Turn your passion into an online business. Open your own VoxBazaar shop and start selling. Founding Makers in the Northern Virginia pilot get free setup and six months of Growth features.</p>
        <ul className="vb-check-list">
          <li><BadgeCheck size={17} /> Open your booth in minutes</li>
          <li><BadgeCheck size={17} /> Your own branded storefront</li>
          <li><BadgeCheck size={17} /> Products, orders and payouts in one dashboard</li>
        </ul>
        <a href={href('/sell')} className="vb-button">Start Selling Today <ArrowRight size={17} /></a>
      </div>
      <div className="vb-maker-icon"><Store size={58} strokeWidth={1.15} /><span>Your Business. Your Booth.<br />Your Marketplace.</span></div>
    </section>
  </>
}
