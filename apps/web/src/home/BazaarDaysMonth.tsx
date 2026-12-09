import type { BazaarEvent } from '../lib/mocks/bazaarDay'
import { EmptyNote } from './ui'

const tz = 'America/New_York'
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString('en-US', { ...o, timeZone: tz })

/**
 * This month's Bazaar Days. Phone: a 4-row list. From md: 4 cards. The next one is navy.
 * `nextId` marks the next event; events before it have ended.
 */
export function BazaarDaysMonth({ events, nextId }: { events: BazaarEvent[]; nextId?: string }) {
  if (!events.length) return <EmptyNote>This month's Bazaar Days will be announced soon.</EmptyNote>
  const list = events.slice(0, 4)
  const nextIndex = Math.max(0, list.findIndex((e) => e.id === nextId))
  const status = (i: number) => i < nextIndex ? 'Ended' : i === nextIndex ? 'Next' : 'Upcoming'
  return <>
    <ol className="m-0 list-none overflow-hidden rounded-xl border border-line-warm p-0 md:hidden">
      {list.map((e, i) => { const next = i === nextIndex; return <li key={e.id} className={'flex justify-between gap-3 px-3.5 py-3 text-[14px] [&+&]:border-t [&+&]:border-line-warm ' + (next ? 'bg-fill text-on-fill' : i < nextIndex ? 'text-ink-2' : 'text-navy')}>
        <span className={next ? 'font-semibold' : ''}>{fmt(e.startsAt, { month: 'short', day: 'numeric' })} · {e.name}</span>
        <span className={'shrink-0 ' + (next ? 'font-semibold text-[light-dark(#FFB27A,#C2410C)]' : 'text-ink-2')}>{status(i)}</span>
      </li> })}
    </ol>
    <ol className="m-0 hidden list-none grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3 p-0 md:grid">
      {list.map((e, i) => { const next = i === nextIndex; return <li key={e.id} className={'rounded-[14px] p-4 ' + (next ? 'bg-fill text-on-fill' : 'border border-line-warm bg-cream-card text-navy')}>
        <p className={'m-0 text-[13px] ' + (next ? 'font-semibold text-[light-dark(#FFB27A,#C2410C)]' : 'text-ink-2')}>{fmt(e.startsAt, { weekday: 'short' })} · {fmt(e.startsAt, { month: 'short', day: 'numeric' })}{next ? ' · Next' : ''}</p>
        <h3 className="m-0 mt-1.5 text-[16px] font-semibold leading-snug">{e.name}</h3>
        <p className={'m-0 mt-2.5 text-[13px] ' + (next ? 'text-on-fill-muted' : 'text-ink-2')}>{i < nextIndex ? 'Ended' : `${e.boothCount} booths · ${e.timeLabel}`}</p>
      </li> })}
    </ol>
  </>
}
