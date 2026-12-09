'use client'
import { useEffect, useState } from 'react'

/**
 * Days and hours until `startsAt`, plus the booth count. Computed only after mount (and every minute),
 * so the server markup and the first client render match: no hydration mismatch.
 */
export function Countdown({ startsAt, endsAt, booths }: { startsAt: string; endsAt: string; booths: number }) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(t)
  }, [])
  const start = Date.parse(startsAt), end = Date.parse(endsAt)
  const ms = now == null ? null : Math.max(0, start - now)
  const live = now != null && now >= start && now < end
  const days = ms == null ? '–' : String(Math.floor(ms / 86_400_000))
  const hours = ms == null ? '–' : String(Math.floor((ms % 86_400_000) / 3_600_000))
  const cell = (value: string, unit: string) => <div className="flex flex-col-reverse rounded-[10px] border border-[light-dark(#E4DCCF,#2B2824)] bg-surface p-2 text-center md:min-w-[78px] md:rounded-xl md:px-3 md:py-2.5">
    <dt className="text-[13px] text-ink-2">{unit}</dt>
    <dd className="m-0 font-display text-[22px] leading-tight text-navy tabular-nums md:text-[28px]">{value}</dd>
  </div>
  return <>
    {live && <p className="m-0 mb-2 text-[15px] font-semibold text-live-ink">Happening now</p>}
    <dl className="m-0 grid grid-cols-3 gap-2 md:flex md:gap-2.5">
      {cell(days, days === '1' ? 'day' : 'days')}{cell(hours, hours === '1' ? 'hour' : 'hours')}{cell(String(booths), 'booths')}
    </dl>
  </>
}
