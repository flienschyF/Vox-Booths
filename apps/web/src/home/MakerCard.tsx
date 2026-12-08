import { Media } from '../components/Cards'
import { href } from '../lib/router'
import type { HomeProduct, HomeShop } from './types'
import { LiveBadge } from './LiveBadge'

/** Meet the makers card: cover, avatar, name, Live or "Opens <time>", state, tagline, 3 thumbnails. */
export function MakerCard({ shop, live, opensLabel, products }: { shop: HomeShop; live: boolean; opensLabel?: string; products: HomeProduct[] }) {
  return <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line-warm bg-white has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-vb-blue">
    <Media src={shop.cover} alt="" className="aspect-[16/9] w-full bg-photo" />
    <div className="flex flex-1 flex-col px-4 pb-4">
      <Media src={shop.logo} alt="" className="-mt-7 size-14 overflow-hidden rounded-full border-[3px] border-white bg-cream" />
      <div className="mt-2 flex items-center justify-between gap-2">
        <h3 className="m-0 min-w-0 truncate text-[17px] font-semibold text-ink">
          <a href={href('/shop/' + shop.slug)} className="text-inherit no-underline outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline">{shop.name}</a>
        </h3>
        {live ? <LiveBadge /> : opensLabel ? <span className="shrink-0 text-[13px] text-ink-2">Opens {opensLabel}</span> : null}
      </div>
      <p className="m-0 mt-0.5 text-[13px] text-ink-2">{[shop.city, shop.state].filter(Boolean).join(', ')}</p>
      {(shop.tagline || shop.story) && <p className="m-0 mt-2 line-clamp-2 text-[14px] leading-snug text-ink">{shop.tagline || shop.story}</p>}
      {products.length > 0 && <ul aria-label={`Products by ${shop.name}`} className="m-0 mt-auto grid list-none grid-cols-3 gap-2 p-0 pt-4">
        {products.slice(0, 3).map((p) => <li key={p.id}><Media src={p.images?.[0]} alt={p.title} className="aspect-square overflow-hidden rounded-xl bg-photo" /></li>)}
      </ul>}
    </div>
  </article>
}
