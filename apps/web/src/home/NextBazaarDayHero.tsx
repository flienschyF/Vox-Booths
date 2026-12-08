'use client'
import { useState } from 'react'
import { Media } from '../components/Cards'
import { href } from '../lib/router'
import type { BazaarEvent, HeroMaker } from '../lib/mocks/bazaarDay'
import type { HomeShop } from './types'
import { Countdown } from './Countdown'
import { eyebrow, focusRing, pillOutline, pillPrimary } from './ui'

const tz = 'America/New_York'
const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: tz })
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: tz })

/** Builds an .ics file for "Add to calendar" from the event the page already has. */
function icsHref(e: BazaarEvent) {
  const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VoxBooths//Bazaar Day//EN', 'BEGIN:VEVENT', 'UID:' + e.id + '@voxbooths',
    'DTSTAMP:' + stamp(new Date().toISOString()), 'DTSTART:' + stamp(e.startsAt), 'DTEND:' + stamp(e.endsAt), 'SUMMARY:' + e.name, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(body)
}

export interface HeroLiveMaker { shop: HomeShop; live: boolean; activity?: string }

export function NextBazaarDayHero({ event, heroMaker, maker }: { event: BazaarEvent | null; heroMaker: HeroMaker | null; maker?: HeroLiveMaker }) {
  const [note, setNote] = useState('')
  // One cream band. From md the photo is absolutely placed: it starts at 52% of the content width, runs
  // to the right edge of the viewport and fills the band's full height, so text and photo share the same
  // top and bottom. The countdown/buttons panel is cream and reaches 40px over the photo's left edge.
  return <section aria-labelledby="hero-title" className="overflow-hidden bg-cream">
    <div className="relative mx-auto flex max-w-[1240px] flex-col md:min-h-[520px] md:flex-row md:px-6">
      <div className="relative h-[220px] md:absolute md:inset-y-0 md:left-[52%] md:right-[calc((100%-100vw)/2)] md:h-auto">
        {heroMaker ? <Media eager src={heroMaker.photo} alt={heroMaker.alt} className="absolute inset-0 size-full" /> : <div aria-hidden="true" className="absolute inset-0 bg-[#E6DCCD]" />}
        {maker && <div className="absolute bottom-3.5 left-3.5 flex min-h-11 flex-wrap items-center gap-x-3.5 gap-y-1 rounded-xl bg-white px-3 py-2.5 shadow-[0_8px_24px_rgba(11,26,48,.10)] md:bottom-14 md:left-16 md:rounded-2xl md:px-[18px] md:py-3.5">
          {maker.live && <span aria-hidden="true" className="size-2 rounded-full bg-live md:size-2.5" />}
          <div className="min-w-0">
            <p className="m-0 text-[13px] font-semibold text-navy md:text-[14px]">{maker.shop.name}{maker.live ? ' is live' : ''}</p>
            {maker.activity && <p className="m-0 hidden text-[14px] text-ink-2 md:block">{[maker.activity, maker.shop.stateName || maker.shop.state].filter(Boolean).join(' · ')}</p>}
          </div>
          <a href={href('/shop/' + maker.shop.slug)} className={'inline-flex min-h-11 items-center rounded text-[13px] font-semibold text-vb-blue no-underline hover:underline md:ml-2 md:text-[14px] ' + focusRing}>Walk in →</a>
        </div>}
      </div>

      <div className="relative z-10 min-w-0 px-4 pb-[26px] pt-[22px] md:flex md:w-[52%] md:flex-col md:justify-center md:py-16 md:pl-0 md:pr-10 lg:pb-[72px]">
        {event ? <>
          <p className={eyebrow}><span className="md:hidden">Next Bazaar Day · {shortDate(event.startsAt)}</span><span className="hidden md:inline">Next Bazaar Day · {longDate(event.startsAt)}</span></p>
          <h1 id="hero-title" className="m-0 mb-2.5 mt-2.5 font-display text-[36px] font-normal leading-[1.08] text-navy [text-wrap:balance] md:mb-4 md:mt-3.5 md:text-[48px] md:leading-[1.04] lg:text-[60px]">{event.name}</h1>
          {event.blurb && <p className="m-0 mb-4 max-w-[480px] text-[15px] leading-[1.55] text-[#3D372F] md:mb-6 md:text-[17px] md:leading-relaxed">{event.blurb}</p>}
          <div className="md:-mr-20 md:rounded-r-2xl md:bg-cream md:py-5 md:pr-6">
          <div className="mb-4 md:mb-[26px] md:flex md:flex-wrap md:items-center md:gap-2.5">
            <Countdown startsAt={event.startsAt} endsAt={event.endsAt} booths={event.boothCount} />
            <p className="m-0 mt-2 text-[13px] text-[#3D372F] md:mt-0 md:pl-1.5 md:text-[14px]">{event.timeLabel}</p>
          </div>
          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:gap-3">
            <button type="button" className={'btn-reset min-h-12 w-full md:w-auto md:px-6 ' + pillPrimary} onClick={() => setNote('Bazaar Day reminders are coming soon. Add it to your calendar for now.')}>Remind me</button>
            <div className="flex gap-2 md:contents">
              <a className={'min-h-11 flex-1 md:min-h-12 md:flex-none md:px-6 ' + pillOutline} href={event.calendarUrl || icsHref(event)} download={event.calendarUrl ? undefined : 'bazaar-day.ics'}>Add to calendar</a>
              {event.boothMapUrl && <a className={'inline-flex min-h-11 flex-1 items-center justify-center rounded px-1.5 text-[14px] font-semibold text-vb-blue no-underline hover:underline md:min-h-12 md:flex-none ' + focusRing} href={href(event.boothMapUrl)}><span className="md:hidden">Booth map →</span><span className="hidden md:inline">See the booth map →</span></a>}
            </div>
          </div>
          <p role="status" className="m-0 mt-2 min-h-5 text-[14px] text-ink-2">{note}</p>
          </div>
        </> : <>
          <h1 id="hero-title" className="m-0 font-display text-[36px] font-normal leading-[1.06] text-navy md:text-[48px] lg:text-[60px]">Every booth is open 24/7</h1>
          <p className="m-0 mt-4 max-w-[480px] text-[16px] leading-relaxed text-[#3D372F]">The next Bazaar Day will be announced soon. Until then, shop independent makers any time.</p>
          <div className="mt-6"><a className={pillPrimary} href={href('/products')}>Shop All</a></div>
        </>}
      </div>
    </div>
  </section>
}
