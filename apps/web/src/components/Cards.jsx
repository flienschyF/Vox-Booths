'use client'
import { useState } from 'react'
import { ArrowUpRight, Bookmark, Store } from 'lucide-react'
import { useSaved } from '../state/saved'
import { formatCents } from '../lib/format'
import { href } from '../lib/router'
import { Stars, VerifiedBadge } from './Reviews'

const stockOf = (p) => (p.variants?.options?.some((o) => o.stock != null) ? p.variants.options.reduce((a, o) => a + (o.stock ?? 0), 0) : p.stock)

export function Media({ src, alt, className = '', eager = false }) {
  const [failed, setFailed] = useState(false)
  return <div className={'vb-media ' + className}>{!failed && src
    ? <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} onError={() => setFailed(true)} />
    : <div className="vb-photo-fallback" role="img" aria-label={alt}><Store size={28} /><span>VoxBazaar</span></div>}</div>
}

const badgeFor = (p) => { const st = stockOf(p); return st === 0 ? 'Sold out' : p.tags?.includes('vintage') ? 'Vintage' : p.personalization ? 'Personalizable'
  : st != null && st <= 3 ? `Only ${st} left` : p.tags?.includes('made-to-order') ? 'Made to order' : p.salePriceCents != null ? 'Sale' : null }

export function ProductCard({ product: p }) {
  const saved = useSaved()
  const isSaved = saved.has(p.slug)
  const badge = badgeFor(p)
  return <article className="vb-product-card">
    <a href={href('/product/' + p.slug)} className="vb-card-image-link"><Media src={p.images?.[0]} alt={p.title} /></a>
    {badge && <span className="vb-card-badge">{badge}</span>}
    <button className={'vb-heart ' + (isSaved ? 'is-liked' : '')} aria-label={isSaved ? 'Remove from saved items' : 'Save item'} aria-pressed={isSaved} onClick={() => saved.toggle(p.slug)}>
      <Bookmark size={18} fill={isSaved ? 'currentColor' : 'none'} />
    </button>
    <div className="vb-card-content">
      <a className="vb-category-label vb-card-shop" href={href('/shop/' + p.shop.slug)}>{p.shop.name} · {p.shop.city}, {p.shop.state}</a>
      <h3><a href={href('/product/' + p.slug)}>{p.title}</a></h3>
      <div className="vb-price">
        {p.hasPriceRange && <span className="vb-price-from">From </span>}{formatCents(p.fromPriceCents)}
        {p.salePriceCents != null && !p.hasPriceRange && <s className="vb-price-was">{formatCents(p.priceCents)}</s>}
      </div>
      {p.ratingCount > 0 ? <Stars value={p.ratingAvg} count={p.ratingCount} size={12} /> : null}
      {p.freeShipping && <div className="vb-card-meta">Free shipping</div>}
    </div>
  </article>
}

export function ShopCard({ shop }) {
  return <article className="vb-booth-card">
    <a href={href('/shop/' + shop.slug)} aria-label={`Visit ${shop.name}`}><Media src={shop.cover} alt={`${shop.name} storefront`} className="vb-booth-image" /></a>
    <div className="vb-booth-content">
      <span className="vb-category-label">{shop.city}, {shop.stateName || shop.state}{shop.founding ? ' · Founding Maker' : ''}</span>
      <div className="vb-shop-trust">{shop.verified && <VerifiedBadge compact />}{shop.ratingCount > 0 && <Stars value={shop.ratingAvg} count={shop.ratingCount} size={12} />}</div>
      <h3><a href={href('/shop/' + shop.slug)}>{shop.name}</a></h3>
      <p>{shop.tagline || shop.story}</p>
      <span className="vb-shop-tag">{shop.category} · {shop.productCount} items{shop.shipping?.pickup ? ' · Local pickup' : ''}</span>
      <a className="vb-card-action" href={href('/shop/' + shop.slug)}><span>Visit booth</span><ArrowUpRight size={17} /></a>
    </div>
  </article>
}
