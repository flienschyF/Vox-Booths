import { href } from '../lib/router'
import type { StoreHours } from '../lib/mocks/bazaarDay'
import type { HomeShop } from './types'
import { focusRing } from './ui'

/** Today's store hours, live booths first. Rows whose shop is unknown are skipped. */
export function StoreHoursToday({ hours, shops }: { hours: StoreHours[]; shops: Map<string, HomeShop> }) {
  const rows = hours.filter((h) => shops.has(h.shopSlug)).sort((a, b) => Number(b.liveNow) - Number(a.liveNow))
  return <div className="rounded-2xl border border-line-warm bg-white p-5">
    <h3 className="m-0 font-display text-[22px] font-normal text-ink">Store hours today</h3>
    {rows.length === 0 ? <p className="m-0 mt-3 text-[14px] text-ink-2">No store hours posted for today yet.</p> :
    <ul className="m-0 mt-3 list-none divide-y divide-line-warm p-0">
      {rows.map((h) => { const s = shops.get(h.shopSlug)!; return <li key={h.shopSlug}>
        <a href={href('/shop/' + s.slug)} className={'flex min-h-12 items-center justify-between gap-3 rounded-lg py-2 text-ink no-underline hover:underline ' + focusRing}>
          <span className="min-w-0 truncate text-[15px] font-medium">{s.name}</span>
          <span className={'shrink-0 text-[13px] ' + (h.liveNow ? 'font-semibold text-live-ink' : 'text-ink-2')}>
            {h.liveNow ? <><span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full bg-live" />Live · {h.hoursLabel}</> : 'Opens ' + h.opensLabel}
          </span>
        </a>
      </li> })}
    </ul>}
  </div>
}
