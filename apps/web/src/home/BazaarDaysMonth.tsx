import type { BazaarEvent } from '../lib/mocks/bazaarDay'
import { EmptyNote } from './ui'

const parts = (iso: string) => {
  const d = new Date(iso), tz = 'America/New_York'
  return { day: d.toLocaleDateString('en-US', { day: 'numeric', timeZone: tz }), month: d.toLocaleDateString('en-US', { month: 'short', timeZone: tz }), weekday: d.toLocaleDateString('en-US', { weekday: 'long', timeZone: tz }) }
}

/** This month's Bazaar Days: a 4-row list on phones, 4 cards from md. The first (next) one is navy. */
export function BazaarDaysMonth({ events }: { events: BazaarEvent[] }) {
  if (!events.length) return <EmptyNote>This month's Bazaar Days will be announced soon.</EmptyNote>
  return <ol className="m-0 grid list-none gap-2.5 p-0 md:grid-cols-2 md:gap-4 xl:grid-cols-4">
    {events.slice(0, 4).map((e, i) => {
      const p = parts(e.startsAt), next = i === 0
      return <li key={e.id} className={'flex items-center gap-4 rounded-2xl border p-4 md:flex-col md:items-start md:gap-3 md:p-5 ' + (next ? 'border-navy bg-navy text-white' : 'border-line-warm bg-white text-ink')}>
        <div className="w-14 shrink-0 text-center md:w-auto md:text-left">
          <span className={'block text-[13px] font-semibold uppercase tracking-[.1em] ' + (next ? 'text-[#F8C9A8]' : 'text-live-ink')}>{p.month}</span>
          <span className="block font-display text-[30px] leading-none">{p.day}</span>
        </div>
        <div className="min-w-0">
          {next && <span className="mb-1 inline-block rounded-full bg-white px-2 py-0.5 text-[12px] font-bold text-navy">Next up</span>}
          <h3 className="m-0 text-[16px] font-semibold leading-snug">{e.name}</h3>
          <p className={'m-0 mt-0.5 text-[13px] ' + (next ? 'text-[#D7DEE9]' : 'text-ink-2')}>{p.weekday} · {e.timeLabel} · {e.boothCount} booths</p>
        </div>
      </li>
    })}
  </ol>
}
