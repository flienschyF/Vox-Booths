'use client'
import { Heart, Star } from 'lucide-react'
import { Media } from '../components/Cards'
import { useSaved } from '../state/saved'
import { formatCents } from '../lib/format'
import { href } from '../lib/router'
import type { HomeProduct } from './types'
import { LiveBadge } from './LiveBadge'
import { focusRing } from './ui'

/**
 * Homepage product card. The price is the backend's integer cents, formatted for display only.
 * The Live badge shows only when the maker is live. Saved state comes from useSaved(), which reads
 * storage after mount, so the heart never causes a hydration mismatch.
 */
export function ProductCard({ product: p, live = false, eager = false }: { product: HomeProduct; live?: boolean; eager?: boolean }) {
  const saved = useSaved()
  const isSaved = saved.ready && saved.has(p.slug)
  const madeToOrder = p.tags?.includes('made-to-order')
  const price = p.fromPriceCents ?? p.salePriceCents ?? p.priceCents
  return <article className="group relative flex h-full flex-col">
    <div className="relative aspect-square overflow-hidden rounded-2xl bg-photo">
      <Media src={p.images?.[0]} alt={p.title} eager={eager} className="size-full transition-transform duration-(--vb-duration-slow) ease-vb group-hover:scale-[1.03] motion-reduce:transition-none" />
      {live && <LiveBadge className="absolute left-2.5 top-2.5" />}
      <a href={href('/product/' + p.slug)} tabIndex={-1} aria-hidden="true" className="absolute inset-x-2.5 bottom-2.5 hidden min-h-11 items-center justify-center rounded-full bg-white text-[14px] font-semibold text-ink no-underline shadow-[0_1px_6px_rgba(11,26,48,.16)] group-focus-within:flex group-hover:flex">Quick view</a>
    </div>
    <button type="button" onClick={() => saved.toggle(p.slug)} aria-pressed={isSaved} aria-label={isSaved ? `Remove ${p.title} from Saved` : `Save ${p.title}`}
      className={'btn-reset absolute right-1.5 top-1.5 z-10 grid size-11 place-items-center rounded-full bg-white hover:text-live-ink ' + focusRing + ' ' + (isSaved ? 'text-live-ink' : 'text-ink')}>
      <Heart size={19} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
    <div className="flex flex-1 flex-col gap-1 pt-3">
      <h3 className="m-0 line-clamp-2 text-[15px] font-medium leading-snug text-ink">
        <a href={href('/product/' + p.slug)} className={'rounded text-inherit no-underline hover:underline ' + focusRing}>{p.title}</a>
      </h3>
      {(p.ratingCount ?? 0) > 0 && p.ratingAvg != null && <p className="m-0 flex items-center gap-1 text-[13px] text-ink-2">
        <Star size={14} fill="currentColor" aria-hidden="true" className="text-star" />
        <span><span className="vb-sr-only">Rated </span>{p.ratingAvg.toFixed(1)}<span className="vb-sr-only"> out of 5,</span> ({p.ratingCount}<span className="vb-sr-only"> reviews</span>)</span>
      </p>}
      {p.shop?.state && <p className="m-0 text-[13px] text-ink-2">Ships from {p.shop.state}</p>}
      <p className="m-0 mt-auto flex flex-wrap items-baseline gap-x-2 pt-1 text-[16px] font-semibold text-ink">
        {p.hasPriceRange && <span className="text-[13px] font-medium text-ink-2">From</span>}{formatCents(price)}
        <span className={'text-[13px] font-medium ' + (madeToOrder ? 'text-ink-2' : 'text-success')}>{madeToOrder ? 'Made to order' : 'Ready to ship'}</span>
      </p>
    </div>
  </article>
}
