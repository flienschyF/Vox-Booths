import { Media } from '../components/Cards'
import { href } from '../lib/router'
import type { HomeShop } from './types'
import { focusRing, ScrollRow } from './ui'

export function NewMakersRow({ shops }: { shops: HomeShop[] }) {
  return <ScrollRow label="New makers" className="gap-4 md:flex-wrap md:gap-6">
    {shops.map((s) => <li key={s.slug} className="w-[92px] shrink-0 snap-start">
      <a href={href('/shop/' + s.slug)} className={'group flex flex-col items-center gap-2 rounded-2xl text-center text-ink no-underline ' + focusRing}>
        <Media src={s.logo} alt="" className="size-[76px] overflow-hidden rounded-full border border-line-warm bg-cream" />
        <span className="line-clamp-2 text-[13px] font-semibold leading-tight group-hover:underline">{s.name}</span>
        {s.state && <span className="text-[13px] leading-none text-ink-2">{s.state}</span>}
      </a>
    </li>)}
  </ScrollRow>
}
