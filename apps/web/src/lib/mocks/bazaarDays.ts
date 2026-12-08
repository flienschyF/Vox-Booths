/**
 * TEMPORARY mock for the Bazaar Days area of My Shop Dashboard, used by src/lib/bazaarDays.ts until PR #118 merges.
 * It answers like the planned API (same shapes, 403/404/409 errors) and keeps claims in memory for this tab only.
 * Bazaar Days fall on Saturdays, 10 am – 4 pm ET, in the current and next month, with a claim deadline two days
 * before. To show every state: in next month the 3rd Saturday is full and the 4th is cancelled.
 * No prices here: Bazaar Day booths are free, and prices only ever come from the backend.
 */
import type { BazaarDay, MyBooth } from '../bazaarDayRules'
import { addMonths, claimState, monthKey, phaseAt } from '../bazaarDayRules'

const TZ = 'America/New_York'
const THEMES = ['Ceramics & clay', 'Woodwork', 'Textiles & fiber', 'Holiday gifts', 'Glass & metal']

/** The UTC instant of a wall-clock time in America/New_York (handles EST/EDT). */
function etInstant(y: number, m: number, d: number, h: number): Date {
  let guess = Date.UTC(y, m - 1, d, h)
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]))
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour)
    guess += Date.UTC(y, m - 1, d, h) - shown
  }
  return new Date(guess)
}

function saturdays(key: string): number[] {
  const [y, m] = key.split('-').map(Number), days: number[] = []
  for (let d = 1; d <= new Date(Date.UTC(y, m, 0)).getUTCDate(); d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 6) days.push(d)
  return days
}

function build(key: string, isNextMonth: boolean): BazaarDay[] {
  const [y, m] = key.split('-').map(Number)
  return saturdays(key).slice(0, 4).map((d, i) => {
    const start = etInstant(y, m, d, 10), end = etInstant(y, m, d, 16)
    const full = isNextMonth && i === 2, cancelled = isNextMonth && i === 3
    const capacity = 24
    const day: BazaarDay = {
      id: `bd_${key}-${String(d).padStart(2, '0')}`, slug: `bazaar-day-${key}-${String(d).padStart(2, '0')}`,
      name: `${new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15)))} Bazaar Day ${i + 1}`,
      theme: THEMES[(m + i) % THEMES.length], startsAt: start.toISOString(), endsAt: end.toISOString(), timeZone: TZ,
      status: cancelled ? 'cancelled' : 'published', phase: 'upcoming', capacity,
      claimedCount: full ? capacity : 6 + ((d * 5) % 13), claimClosesAt: new Date(start.getTime() - 2 * 86400_000).toISOString(),
    }
    return { ...day, phase: phaseAt(day) }
  })
}

const months = () => { const now = monthKey(); return { [now]: build(now, false), [addMonths(now, 1)]: build(addMonths(now, 1), true) } as Record<string, BazaarDay[]> }
let days: Record<string, BazaarDay[]> | null = null
const booths = new Map<string, MyBooth>()
const all = () => Object.values(days ??= months()).flat()
const summary = (d: BazaarDay) => ({ id: d.id, slug: d.slug, name: d.name, startsAt: d.startsAt, endsAt: d.endsAt, timeZone: d.timeZone, phase: phaseAt(d), status: d.status })
const fail = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code })
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 120))
const find = (id: string) => { const d = all().find((x) => x.id === id || x.slug === id); if (!d) throw fail(404, 'NOT_FOUND', 'Bazaar Day not found'); return d }

export const mockBazaarDays = {
  month: (key: string) => wait((days ??= months())[key] ?? []),
  next: () => { const d = all().find((x) => x.status === 'published' && phaseAt(x) !== 'ended'); return d ? wait(d) : Promise.reject(fail(404, 'NOT_FOUND', 'No upcoming Bazaar Day')) },
  detail: (idOrSlug: string) => wait({ ...find(idOrSlug), booths: [] }),
  /** Mirrors the planned API: 409 when the state does not allow a claim. Shop approval (403) is checked by the page. */
  claim: (id: string) => {
    const day = find(id), mine = booths.get(day.id), st = claimState(day, { mine, shopApproved: true })
    if (st.kind !== 'claimable') {
      const code = st.kind === 'claimed' ? 'BOOTH_ALREADY_CLAIMED' : { full: 'BAZAAR_FULL', closed: 'CLAIMING_CLOSED', started: 'BAZAAR_STARTED', ended: 'BAZAAR_STARTED', cancelled: 'BAZAAR_NOT_PUBLISHED', shop: 'SHOP_NOT_APPROVED' }[st.reason]
      return Promise.reject(fail(code === 'SHOP_NOT_APPROVED' ? 403 : 409, code, 'This booth can no longer be claimed.'))
    }
    day.claimedCount++
    const booth: MyBooth = { id: mine?.id ?? 'bb_' + day.id, bazaarDayId: day.id, status: 'claimed', claimedAt: new Date().toISOString(), withdrawnAt: null, bazaarDay: summary(day) }
    booths.set(day.id, booth)
    return wait({ ...booth, bazaarDay: summary(day) })
  },
  withdraw: (id: string) => {
    const day = find(id), mine = booths.get(day.id)
    if (!mine || mine.status !== 'claimed') return Promise.reject(fail(404, 'NOT_FOUND', 'You have no booth at this Bazaar Day'))
    if (phaseAt(day) !== 'upcoming') return Promise.reject(fail(409, 'BAZAAR_STARTED', 'This booth can no longer be withdrawn.'))
    day.claimedCount--
    mine.status = 'withdrawn'; mine.withdrawnAt = new Date().toISOString()
    return wait({ ...mine, bazaarDay: summary(day) })
  },
  myBooths: () => wait([...booths.values()].map((b) => ({ ...b, bazaarDay: summary(find(b.bazaarDayId)) }))),
}
