import { Clock } from 'lucide-react'
import { href } from '../lib/router'
import type { LiveBooth } from '../lib/mocks/bazaarDay'
import type { HomeShop } from './types'
import { BoothCard } from './BoothCard'
import { EmptyNote, focusRing, HomeHeading, HomeSection, ScrollRow } from './ui'

/** Up to 3 live booths plus the "still sells 24/7" card. Booths whose shop is unknown are skipped. */
export function OpenNowRow({ booths, shops }: { booths: LiveBooth[]; shops: Map<string, HomeShop> }) {
  const live = booths.map((b) => ({ b, s: shops.get(b.shopSlug) })).filter((x): x is { b: LiveBooth; s: HomeShop } => !!x.s).slice(0, 3)
  return <HomeSection label="Open now">
    <HomeHeading title="Open now" body="Makers in their booths right now. Walk in and say hello." link="/makers" linkText="All makers" />
    {live.length === 0 && <div className="mb-4"><EmptyNote>No makers are live right now. Every booth still sells 24/7.</EmptyNote></div>}
    <ScrollRow label="Live booths" className="md:grid md:grid-cols-2 md:gap-5 lg:grid-cols-4">
      {live.map(({ b, s }) => <li key={s.slug} className="w-[80%] shrink-0 snap-start md:w-auto">
        <BoothCard live slug={s.slug} name={s.name} cover={s.cover} logo={s.logo} activity={b.activity} state={s.state} />
      </li>)}
      <li className="w-[80%] shrink-0 snap-start md:w-auto">
        <a href={href('/products')} className={'flex h-full min-h-44 flex-col justify-between gap-4 rounded-2xl border-2 border-line-warm bg-cream p-5 text-ink no-underline hover:border-ink/30 ' + focusRing}>
          <Clock size={26} strokeWidth={1.6} aria-hidden="true" className="text-ink-2" />
          <span>
            <b className="block font-display text-[22px] font-normal leading-snug">Booth closed? It still sells 24/7</b>
            <span className="mt-1 block text-[14px] text-ink-2">Order any time. Makers reply during their store hours.</span>
            <span className="mt-3 block text-[14px] font-semibold text-vb-blue">Shop All</span>
          </span>
        </a>
      </li>
    </ScrollRow>
  </HomeSection>
}
