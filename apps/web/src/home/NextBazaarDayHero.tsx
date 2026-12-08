'use client'
import { useState } from 'react'
import { Bell, CalendarPlus, Map } from 'lucide-react'
import { Media } from '../components/Cards'
import { href } from '../lib/router'
import type { BazaarEvent, HeroMaker } from '../lib/mocks/bazaarDay'
import type { HomeShop } from './types'
import { Countdown } from './Countdown'
import { focusRing, pillOutline, pillPrimary } from './ui'

const eyebrowDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York' })

/** Builds an .ics file for "Add to calendar" from the event the page already has. */
function icsHref(e: BazaarEvent) {
  const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VoxBooths//Bazaar Day//EN', 'BEGIN:VEVENT', 'UID:' + e.id + '@voxbooths',
    'DTSTAMP:' + stamp(new Date().toISOString()), 'DTSTART:' + stamp(e.startsAt), 'DTEND:' + stamp(e.endsAt), 'SUMMARY:' + e.name, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(body)
}

export function NextBazaarDayHero({ event, heroMaker, makerShop, makerLive }: { event: BazaarEvent | null; heroMaker: HeroMaker | null; makerShop?: HomeShop; makerLive: boolean }) {
  const [note, setNote] = useState('')
  return <section aria-labelledby="hero-title" className="bg-cream">
    <div className="vb-shell grid gap-6 pb-10 pt-0 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:items-center md:gap-10 md:py-14 lg:gap-14">
      {/* Phone: photo first (order), side by side from md. */}
      <div className="relative order-first -mx-4 md:order-last md:mx-0">
        {heroMaker
          ? <Media eager src={heroMaker.photo} alt={heroMaker.alt} className="aspect-[4/3] w-full overflow-hidden bg-photo md:aspect-[4/5] md:rounded-2xl" />
          : <div className="aspect-[4/3] bg-photo md:aspect-[4/5] md:rounded-2xl" aria-hidden="true" />}
        {heroMaker && makerShop && <a href={href('/shop/' + makerShop.slug)} className={'absolute bottom-3 left-4 flex min-h-11 items-center gap-3 rounded-2xl bg-white px-3.5 py-2.5 text-ink no-underline shadow-[0_2px_12px_rgba(11,26,48,.14)] md:bottom-4 md:left-4 ' + focusRing}>
          {makerLive && <span aria-hidden="true" className="size-2.5 rounded-full bg-live" />}
          <span className="text-[14px] leading-snug"><b className="font-semibold">{makerShop.name}</b>{makerLive ? ' is live' : ''}<span className="text-vb-blue"> · Walk in</span></span>
        </a>}
      </div>

      <div className="min-w-0">
        {event ? <>
          <p className="m-0 mb-3 text-[13px] font-semibold uppercase tracking-[.12em] text-live-ink">Next Bazaar Day · {eyebrowDate(event.startsAt)}</p>
          <h1 id="hero-title" className="m-0 font-display text-[36px] font-normal leading-[1.06] tracking-[-.02em] text-ink [text-wrap:balance] md:text-[48px] lg:text-[60px]">{event.name}</h1>
          {event.blurb && <p className="m-0 mt-4 max-w-[34rem] text-[16px] leading-relaxed text-ink-2 md:text-[17px]">{event.blurb}</p>}
          <div className="mt-6"><Countdown startsAt={event.startsAt} endsAt={event.endsAt} booths={event.boothCount} /></div>
          <p className="m-0 mt-3 text-[15px] font-semibold text-ink">{event.timeLabel}</p>
          <div className="mt-6 flex flex-col gap-3 md:flex-row md:flex-wrap">
            <button type="button" className={'btn-reset w-full md:w-auto ' + pillPrimary} onClick={() => setNote('Bazaar Day reminders are coming soon. Add it to your calendar for now.')}><Bell size={18} aria-hidden="true" /> Remind me</button>
            <a className={'w-full md:w-auto ' + pillOutline} href={event.calendarUrl || icsHref(event)} download={event.calendarUrl ? undefined : 'bazaar-day.ics'}><CalendarPlus size={18} aria-hidden="true" /> Add to calendar</a>
            {event.boothMapUrl && <a className={'w-full md:w-auto ' + pillOutline} href={href(event.boothMapUrl)}><Map size={18} aria-hidden="true" /> See the booth map</a>}
          </div>
          <p role="status" className="m-0 mt-3 min-h-5 text-[14px] text-ink-2">{note}</p>
        </> : <>
          <h1 id="hero-title" className="m-0 font-display text-[36px] font-normal leading-[1.06] text-ink md:text-[48px] lg:text-[60px]">Every booth is open 24/7</h1>
          <p className="m-0 mt-4 max-w-[34rem] text-[16px] leading-relaxed text-ink-2">The next Bazaar Day will be announced soon. Until then, shop independent makers any time.</p>
          <div className="mt-6"><a className={pillPrimary} href={href('/products')}>Shop All</a></div>
        </>}
      </div>
    </div>
  </section>
}

