'use client'
import { useEffect, useState } from 'react'

/**
 * Days and hours until `startsAt`. Computed only after mount (and every minute), so the server
 * markup and the first client render match: no hydration mismatch.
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
  const cell = (value: string, unit: string) => <div className="min-w-[84px] rounded-2xl border border-line-warm bg-white px-4 py-3">
    <dt className="mt-1.5 text-[13px] font-medium text-ink-2">{unit}</dt>
    <dd className="m-0 font-display text-[30px] leading-none text-ink tabular-nums md:text-[34px]">{value}</dd>
  </div>
  return <div>
    {live ? <p className="m-0 text-[15px] font-semibold text-live-ink">Happening now</p> : null}
    <dl className="m-0 flex flex-wrap gap-2.5 [&>div]:flex [&>div]:flex-col-reverse" aria-live="off">
      {cell(days, days === '1' ? 'day' : 'days')}{cell(hours, hours === '1' ? 'hour' : 'hours')}{cell(String(booths), 'booths')}
    </dl>
  </div>
}
