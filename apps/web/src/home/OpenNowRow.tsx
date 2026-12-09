import { href } from '../lib/router'
import type { LiveBooth } from '../lib/mocks/bazaarDay'
import type { HomeShop } from './types'
import { BoothCard } from './BoothCard'
import { focusRing, HomeHeading, ScrollRow } from './ui'

/** Up to 3 live booths plus the "Booth closed?" card. Booths whose shop is unknown are skipped. */
export function OpenNowRow({ booths, shops }: { booths: LiveBooth[]; shops: Map<string, HomeShop> }) {
  const live = booths.map((b) => ({ b, s: shops.get(b.shopSlug) })).filter((x): x is { b: LiveBooth; s: HomeShop } => !!x.s).slice(0, 3)
  return <section id="open-now" aria-label="Open now" className="scroll-mt-32 mx-auto max-w-[1240px] pb-2 pt-[26px] md:px-6 md:pb-4 md:pt-14">
    <div className="px-4 md:px-0">
      <HomeHeading dot title="Open now" body={<span className="hidden md:inline">Makers at their counter right now. Walk in, watch, and ask a question.</span>} link="/makers" linkText="All open booths" />
    </div>
    <ScrollRow label="Live booths" className="mx-0 md:grid md:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] md:gap-4">
      {live.map(({ b, s }) => <li key={s.slug} className="w-[220px] shrink-0 snap-start md:w-auto">
        <BoothCard live slug={s.slug} name={s.name} cover={s.cover} activity={b.activity} state={s.state} />
      </li>)}
      <li className={'w-[220px] shrink-0 snap-start md:w-auto' + (live.length ? ' max-md:hidden' : '')}>
        <a href={href('/products')} className={'flex h-full min-h-32 flex-col justify-center gap-1.5 rounded-xl border border-dashed border-[light-dark(#CFC6B8,#3A352F)] bg-cream-card p-[18px] text-navy no-underline hover:border-navy md:rounded-[14px] ' + focusRing}>
          <span className="text-[15px] font-semibold">Booth closed?</span>
          <span className="text-[14px] leading-normal text-ink-2">It still sells 24/7. Shop any booth, any time.</span>
        </a>
      </li>
    </ScrollRow>
  </section>
}
