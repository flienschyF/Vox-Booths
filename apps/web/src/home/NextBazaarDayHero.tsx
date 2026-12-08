'use client'
import { useState } from 'react'
import Image from 'next/image'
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
  // One full-bleed photo behind the whole hero. From 640px a horizontal overlay fades it into cream behind
  // the text: solid cream to 30%, a soft transition to 55%, transparent from 60% (the one gradient the
  // brief allows). The photo is positioned so the subject sits in the right ~60%. Phone: photo on top,
  // a short vertical fade into cream, text below on cream.
  const card = maker && <div className="flex min-h-11 flex-wrap items-center gap-x-3.5 gap-y-1 rounded-xl bg-surface px-3 py-2.5 shadow-[0_8px_24px_rgba(11,26,48,.10)] min-[40rem]:rounded-2xl min-[40rem]:px-[18px] min-[40rem]:py-3.5">
    {maker.live && <span aria-hidden="true" className="size-2 rounded-full bg-live min-[40rem]:size-2.5" />}
    <div className="min-w-0">
      <p className="m-0 text-[13px] font-semibold text-heading min-[40rem]:text-[14px]">{maker.shop.name}{maker.live ? ' is live' : ''}</p>
      {maker.activity && <p className="m-0 hidden text-[14px] text-ink-2 lg:block">{[maker.activity, maker.shop.stateName || maker.shop.state].filter(Boolean).join(' · ')}</p>}
    </div>
    <a href={href('/shop/' + maker.shop.slug)} className={'inline-flex min-h-11 items-center rounded text-[13px] font-semibold text-vb-accent no-underline hover:underline min-[40rem]:text-[14px] ' + focusRing}>Walk in →</a>
  </div>
  return <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-cream">
    <div className="relative h-[240px] min-[40rem]:absolute min-[40rem]:inset-0 min-[40rem]:h-auto">
      {/* The photo box starts under the solid cream (from 640px), which shifts the market's centre into the right part. */}
      <div className="absolute inset-0 min-[40rem]:left-[30%] lg:left-[24%]">
      {heroMaker ? <Image src={heroMaker.photo} alt={heroMaker.alt} fill priority sizes="100vw"
        className="object-cover object-[50%_60%] min-[40rem]:object-[48%_55%] lg:object-[50%_58%]" /> : <div aria-hidden="true" className="absolute inset-0 bg-sand" />}
      </div>
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-16 bg-linear-to-b from-cream/0 to-cream min-[40rem]:inset-0 min-[40rem]:h-auto min-[40rem]:bg-[linear-gradient(to_right,var(--color-cream)_0%,var(--color-cream)_45%,color-mix(in_srgb,var(--color-cream)_85%,transparent)_55%,color-mix(in_srgb,var(--color-cream)_35%,transparent)_64%,transparent_72%)] lg:bg-[linear-gradient(to_right,var(--color-cream)_0%,var(--color-cream)_30%,color-mix(in_srgb,var(--color-cream)_80%,transparent)_40%,color-mix(in_srgb,var(--color-cream)_30%,transparent)_50%,transparent_58%)]" />
      {card && <div className="absolute left-3 top-3 min-[40rem]:hidden">{card}</div>}
    </div>
    <div className="relative mx-auto max-w-[1240px] min-[40rem]:flex min-[40rem]:min-h-[540px] min-[40rem]:items-center min-[40rem]:px-6">
      {card && <div className="absolute bottom-14 right-6 hidden min-[40rem]:block">{card}</div>}
      <div className="min-w-0 px-4 pb-[26px] pt-2 min-[40rem]:w-[58%] min-[40rem]:px-0 min-[40rem]:pb-24 min-[40rem]:pt-16 lg:w-[50%] lg:pb-[104px]">
        {event ? <>
          <p className={eyebrow}><span className="min-[40rem]:hidden">Next Bazaar Day · {shortDate(event.startsAt)}</span><span className="hidden min-[40rem]:inline">Next Bazaar Day · {longDate(event.startsAt)}</span></p>
          <h1 id="hero-title" className="m-0 mb-2.5 mt-2.5 font-display text-[36px] font-normal leading-[1.08] text-heading [text-wrap:balance] min-[40rem]:mb-4 min-[40rem]:mt-3.5 min-[40rem]:text-[48px] min-[40rem]:leading-[1.04] lg:text-[60px]">{event.name}</h1>
          {event.blurb && <p className="m-0 mb-4 max-w-[480px] text-[15px] leading-[1.55] text-ink-3 min-[40rem]:mb-6 min-[40rem]:text-[17px] min-[40rem]:leading-relaxed">{event.blurb}</p>}
          <div className="mb-4 min-[40rem]:mb-[26px] min-[40rem]:flex min-[40rem]:flex-wrap min-[40rem]:items-center min-[40rem]:gap-2.5">
            <Countdown startsAt={event.startsAt} endsAt={event.endsAt} booths={event.boothCount} />
            <p className="m-0 mt-2 text-[13px] text-ink-3 min-[40rem]:mt-0 min-[40rem]:pl-1.5 min-[40rem]:text-[14px]">{event.timeLabel}</p>
          </div>
          <div className="flex flex-col gap-2 min-[40rem]:flex-row min-[40rem]:flex-wrap min-[40rem]:gap-3">
            <button type="button" className={'btn-reset min-h-12 w-full min-[40rem]:w-auto min-[40rem]:px-6 ' + pillPrimary} onClick={() => setNote('Bazaar Day reminders are coming soon. Add it to your calendar for now.')}>Remind me</button>
            <div className="flex gap-2 min-[40rem]:contents">
              <a className={'min-h-11 flex-1 min-[40rem]:min-h-12 min-[40rem]:flex-none min-[40rem]:px-6 ' + pillOutline} href={event.calendarUrl || icsHref(event)} download={event.calendarUrl ? undefined : 'bazaar-day.ics'}>Add to calendar</a>
              {event.boothMapUrl && <a className={'inline-flex min-h-11 flex-1 items-center justify-center rounded px-1.5 text-[14px] font-semibold text-vb-accent no-underline hover:underline min-[40rem]:min-h-12 min-[40rem]:flex-none ' + focusRing} href={href(event.boothMapUrl)}><span className="min-[40rem]:hidden">Booth map →</span><span className="hidden min-[40rem]:inline">See the booth map →</span></a>}
            </div>
          </div>
          <p role="status" className="m-0 mt-2 min-h-5 text-[14px] text-ink-2">{note}</p>
        </> : <>
          <h1 id="hero-title" className="m-0 font-display text-[36px] font-normal leading-[1.06] text-heading min-[40rem]:text-[48px] lg:text-[60px]">Every booth is open 24/7</h1>
          <p className="m-0 mt-4 max-w-[480px] text-[16px] leading-relaxed text-ink-3">The next Bazaar Day will be announced soon. Until then, shop independent makers any time.</p>
          <div className="mt-6"><a className={pillPrimary} href={href('/products')}>Shop All</a></div>
        </>}
      </div>
    </div>
  </section>
}
