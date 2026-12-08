'use client'
// My Shop Dashboard › Bazaar Days. Marketplace Admin schedules about four Bazaar Days a month; any approved shop
// claims one booth per Bazaar Day until it is full. All data comes through src/lib/bazaarDays.ts.
import { useEffect, useId, useRef, useState } from 'react'
import { CalendarDays, CheckCircle2, Clock, Store, Tent } from 'lucide-react'
import { useResource } from '../lib/useResource'
import { Async, EmptyState } from '../components/ui'
import { href } from '../lib/router'
import { LiveBadge } from '../home/LiveBadge'
import {
  actionErrorMessage, boothsLabel, claimBooth, claimDeadline, claimState, dayWhen, loadSellerBazaarDays, monthTitle, phaseAt,
  withdrawBooth, type BazaarDay, type BazaarDaySummary, type MyBooth, type SellerBazaarData,
} from '../lib/bazaarDays'
import { PageHeader, Panel, StatusPill } from './ui'

export function SellerBazaarDays() {
  const res = useResource<SellerBazaarData>(() => loadSellerBazaarDays(), [])
  const [notice, setNotice] = useState('')
  return <div className="flex flex-col gap-5">
    <PageHeader title="Bazaar Days"
      description="Bazaar Days are promoted market days on VoxBooths. Claim a booth for your shop and buyers can find you on the day. Booths are free; one per shop per Bazaar Day." />
    <p role="status" aria-live="polite" className="sr-only">{notice}</p>
    <Async resource={res} skeleton={{ variant: 'list', count: 4 }} errorTitle="Bazaar Days couldn’t load">
      {(data) => <BazaarDaysView data={data} onChanged={async (msg) => { setNotice(msg); await res.reload() }} />}
    </Async>
  </div>
}

function BazaarDaysView({ data, onChanged }: { data: SellerBazaarData; onChanged: (message: string) => Promise<void> }) {
  const mine = new Map(data.myBooths.filter((b) => b.status === 'claimed').map((b) => [b.bazaarDayId, b]))
  const any = data.months.some((m) => m.days.length)
  return <>
    {!data.shopApproved && <div className="flex items-start gap-2.5 rounded-xl bg-warn-wash p-3.5 text-sm text-warn">
      <Store size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>Your shop must be approved before you can claim a booth. <a className="font-semibold text-warn underline" href={href('/studio')}>See your shop status</a></span>
    </div>}
    {any
      ? data.months.map((m) => <Panel key={m.key} title={monthTitle(m.key)}>
        {m.days.length
          ? <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2 xl:grid-cols-3">{m.days.map((day) => <li key={day.id}>
            <DayCard day={day} mine={mine.get(day.id) ?? null} shopApproved={data.shopApproved} onChanged={onChanged} />
          </li>)}</ul>
          : <p className="m-0 text-sm text-muted">No Bazaar Days scheduled this month yet.</p>}
      </Panel>)
      : <EmptyState compact icon={Tent} title="No Bazaar Days scheduled yet" body="When Marketplace Admin schedules a Bazaar Day, it appears here and you can claim your booth." />}
    <MyBooths booths={[...mine.values()]} />
  </>
}

function PhaseBadge({ day }: { day: BazaarDay | BazaarDaySummary }) {
  if (day.status === 'cancelled') return <StatusPill status="cancelled" label="Cancelled" />
  const phase = phaseAt(day)
  if (phase === 'live') return <LiveBadge label="Live now" className="border border-line-warm" />
  if (phase === 'ended') return <StatusPill status="ended" label="Ended" />
  return <StatusPill status="published" label="Upcoming" />
}

function DayCard({ day, mine, shopApproved, onChanged }: { day: BazaarDay; mine: MyBooth | null; shopApproved: boolean; onChanged: (message: string) => Promise<void> }) {
  const state = claimState(day, { mine, shopApproved })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const titleId = useId(), reasonId = useId(), confirmId = useId()
  const confirmRef = useRef<HTMLParagraphElement>(null), withdrawRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (confirming) confirmRef.current?.focus() }, [confirming])
  const deadline = claimDeadline(day)

  const run = async (action: 'claim' | 'withdraw') => {
    setBusy(true); setError('')
    try {
      await (action === 'claim' ? claimBooth(day.id) : withdrawBooth(day.id))
      setConfirming(false)
      await onChanged(action === 'claim' ? `Booth claimed for ${day.name}.` : `Your booth for ${day.name} was withdrawn.`)
    } catch (e: any) {
      setError(actionErrorMessage(e, action))
      if (e?.status === 409) await onChanged('')
    } finally { setBusy(false) }
  }

  return <article aria-labelledby={titleId} className={'flex h-full flex-col gap-3 rounded-[14px] border-2 bg-white p-4 ' + (state.kind === 'claimed' ? 'border-vb-blue' : 'border-line')}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 id={titleId} className="m-0 font-sans text-[16px] font-semibold text-ink">{day.name}</h3>
        {day.theme && <p className="m-0 mt-0.5 text-sm text-muted">{day.theme}</p>}
      </div>
      <PhaseBadge day={day} />
    </div>
    <dl className="m-0 grid gap-1.5 text-sm text-ink">
      <div className="flex items-center gap-2"><dt className="sr-only">When</dt><CalendarDays size={15} aria-hidden="true" className="shrink-0 text-muted" /><dd className="m-0">{dayWhen(day)}</dd></div>
      <div className="flex items-center gap-2"><dt className="sr-only">Booths</dt><Tent size={15} aria-hidden="true" className="shrink-0 text-muted" /><dd className="m-0">{boothsLabel(day)}</dd></div>
      {deadline && <div className="flex items-center gap-2"><dt className="sr-only">Claim deadline</dt><Clock size={15} aria-hidden="true" className="shrink-0 text-muted" /><dd className="m-0">Claim by {deadline}</dd></div>}
    </dl>

    <div className="mt-auto flex flex-col gap-2 pt-1">
      {state.kind === 'claimable' && <button type="button" className="vbx-btn min-h-11 w-full rounded-full" disabled={busy} onClick={() => run('claim')}
        aria-label={`Claim your booth for ${day.name}`}>{busy ? 'Claiming…' : 'Claim your booth'}</button>}

      {state.kind === 'claimed' && !confirming && <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-success"><CheckCircle2 size={18} aria-hidden="true" />Booth claimed</span>
        {state.canWithdraw && <button ref={withdrawRef} type="button" className="vbx-btn-outline min-h-11 rounded-full px-4" onClick={() => setConfirming(true)}
          aria-label={`Withdraw your booth for ${day.name}`}>Withdraw</button>}
      </div>}

      {state.kind === 'claimed' && confirming && <div role="group" aria-labelledby={confirmId} className="rounded-xl border border-line bg-canvas p-3">
        <p id={confirmId} ref={confirmRef} tabIndex={-1} className="m-0 text-sm text-ink outline-none">Withdraw your booth for {day.name}? Another shop may claim it, and you can claim again only while booths are left.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" className="vbx-btn min-h-11 rounded-full px-4" disabled={busy} onClick={() => run('withdraw')}>{busy ? 'Withdrawing…' : 'Yes, withdraw'}</button>
          <button type="button" className="vbx-btn-outline min-h-11 rounded-full px-4" disabled={busy} onClick={() => { setConfirming(false); setTimeout(() => withdrawRef.current?.focus()) }}>Keep my booth</button>
        </div>
      </div>}

      {state.kind === 'blocked' && <>
        <button type="button" className="vbx-btn min-h-11 w-full rounded-full" disabled aria-describedby={reasonId}>{state.label}</button>
        <p id={reasonId} className="m-0 text-sm text-muted">{state.message}{state.link && <> <a className="font-semibold text-vb-link underline" href={href(state.link.href)}>{state.link.label}</a></>}</p>
      </>}

      {error && <p role="alert" className="m-0 rounded-lg bg-danger-wash px-3 py-2 text-sm text-danger">{error}</p>}
    </div>
  </article>
}

function MyBooths({ booths }: { booths: MyBooth[] }) {
  const sorted = [...booths].sort((a, b) => Date.parse(a.bazaarDay.startsAt) - Date.parse(b.bazaarDay.startsAt))
  return <Panel title="My booths" id="my-booths">
    {sorted.length
      ? <ul className="m-0 list-none p-0">{sorted.map((b) => <li key={b.id} className="flex min-h-14 flex-col gap-1 border-b border-line py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0"><p className="m-0 font-semibold text-ink">{b.bazaarDay.name}</p><p className="m-0 text-sm text-muted">{dayWhen(b.bazaarDay)}</p></div>
        <PhaseBadge day={b.bazaarDay} />
      </li>)}</ul>
      : <p className="m-0 text-sm text-muted">You haven’t claimed a booth yet. Pick a Bazaar Day above and claim your booth.</p>}
  </Panel>
}
