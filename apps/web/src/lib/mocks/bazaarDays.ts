/**
 * TEMPORARY mock for Bazaar Days, used by src/lib/bazaarDays.ts until PR #118 merges.
 * One store serves both My Shop Dashboard (the seller functions) and Marketplace Admin (the admin functions), so an
 * admin change shows up on the seller page. It is kept in sessionStorage, read and written only inside these async
 * functions (never during render), so it survives a reload or a switch of signed-in user in the same tab.
 *
 * Seed: Saturdays, 10 am – 4 pm ET, in the current and next month, claim deadline two days before. To show every
 * state, next month's 3rd Saturday is full and its 4th is cancelled. Booths of other shops are synthetic, with
 * public shop info only. The signed-in seller's shop is "Blue Ridge Clayworks" (the fixture seller).
 * No prices here: Bazaar Day booths are free, and prices only ever come from the backend.
 */
import type { BazaarDay, BazaarDaySummary, MyBooth } from '../bazaarDayRules'
import { addMonths, claimState, monthKey, phaseAt } from '../bazaarDayRules'
import type { AdminBazaarDay, AdminBooth, BazaarDayInput } from '../bazaarDayAdminRules'
import { canTransition, zonedToUtc } from '../bazaarDayAdminRules'

const TZ = 'America/New_York'
const KEY = 'voxbazaar-bazaar-days-mock-v1'
const THEMES = ['Ceramics & clay', 'Woodwork', 'Textiles & fiber', 'Holiday gifts', 'Glass & metal']
const MY_SHOP = { shopId: 'shp_blueridge', shopName: 'Blue Ridge Clayworks', shopSlug: 'blue-ridge-clayworks', city: 'Asheville', state: 'NC' }
const OTHER_SHOPS = [
  ['Green Mountain Woodshop', 'Burlington', 'VT'], ['Shenandoah Basket Co.', 'Harrisonburg', 'VA'], ['Indigo & Oak Dye Studio', 'Richmond', 'VA'],
  ['Potomac Glassworks', 'Alexandria', 'VA'], ['Steel City Metalworks', 'Pittsburgh', 'PA'], ['Lone Star Leather', 'Austin', 'TX'],
  ['Harbor Light Candles', 'Portland', 'ME'], ['Prairie Loom', 'Lawrence', 'KS'], ['Desert Bloom Ceramics', 'Tucson', 'AZ'],
] as const

interface StoredBooth extends AdminBooth { mine: boolean }
interface Store { days: AdminBazaarDay[]; booths: StoredBooth[]; seq: number }

const fail = (status: number, code: string, message: string, details?: { field: string; message: string }[]) => Object.assign(new Error(message), { status, code, ...(details ? { details } : {}) })
const reply = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 120))
const pad = (n: number) => String(n).padStart(2, '0')

function saturdays(key: string): number[] {
  const [y, m] = key.split('-').map(Number), days: number[] = []
  for (let d = 1; d <= new Date(Date.UTC(y, m, 0)).getUTCDate(); d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 6) days.push(d)
  return days
}

function seed(): Store {
  const store: Store = { days: [], booths: [], seq: 0 }
  const first = monthKey()
  for (const [mi, key] of [first, addMonths(first, 1)].entries()) {
    const [y, m] = key.split('-').map(Number)
    saturdays(key).slice(0, 4).forEach((d, i) => {
      const date = `${key}-${pad(d)}`, start = zonedToUtc(date, '10:00')!, end = zonedToUtc(date, '16:00')!
      const full = mi === 1 && i === 2, cancelled = mi === 1 && i === 3, capacity = 24
      const id = `bd_${date}`
      store.days.push({
        id, slug: `bazaar-day-${date}`, name: `${new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15)))} Bazaar Day ${i + 1}`,
        theme: THEMES[(m + i) % THEMES.length], description: 'A promoted market day on VoxBooths.', startsAt: start.toISOString(), endsAt: end.toISOString(), timeZone: TZ,
        status: cancelled ? 'cancelled' : 'published', phase: 'upcoming', capacity, claimedCount: 0,
        claimClosesAt: new Date(start.getTime() - 2 * 86400_000).toISOString(), cancelReason: cancelled ? 'Venue partner unavailable' : null, createdBy: 'usr_fx_superadmin',
      })
      const claimed = full ? capacity : 6 + ((d * 5) % 13)
      for (let b = 0; b < claimed; b++) {
        const [shopName, city, state] = OTHER_SHOPS[b % OTHER_SHOPS.length]
        const n = Math.floor(b / OTHER_SHOPS.length)
        store.booths.push({ id: `bb_${date}_${b}`, bazaarDayId: id, shopId: `shp_mock_${b}`, shopName: n ? `${shopName} ${n + 1}` : shopName,
          shopSlug: `mock-shop-${b}`, city, state, status: 'claimed', claimedAt: new Date(start.getTime() - (20 - (b % 10)) * 86400_000).toISOString(),
          withdrawnAt: null, removedReason: null, mine: false })
      }
    })
  }
  return store
}

let memory: Store | null = null
function load(): Store {
  if (memory) return memory
  try { const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(KEY) : null; if (raw) return (memory = JSON.parse(raw)) } catch { /* fall through to a fresh seed */ }
  return (memory = seed())
}
function save() { try { if (memory && typeof sessionStorage !== 'undefined') sessionStorage.setItem(KEY, JSON.stringify(memory)) } catch { /* storage full or blocked: the tab keeps working in memory */ } }

/** claimedCount and phase are derived, as in the API. */
const view = (s: Store, d: AdminBazaarDay): AdminBazaarDay => ({ ...d, claimedCount: s.booths.filter((b) => b.bazaarDayId === d.id && b.status === 'claimed').length, phase: phaseAt(d) })
const publicDay = (s: Store, d: AdminBazaarDay): BazaarDay => { const { description: _d, cancelReason: _c, createdBy: _b, ...rest } = view(s, d); return rest }
const summary = (s: Store, d: AdminBazaarDay): BazaarDaySummary => { const v = view(s, d); return { id: v.id, slug: v.slug, name: v.name, startsAt: v.startsAt, endsAt: v.endsAt, timeZone: v.timeZone, phase: v.phase, status: v.status } }
const find = (s: Store, idOrSlug: string) => { const d = s.days.find((x) => x.id === idOrSlug || x.slug === idOrSlug); if (!d) throw fail(404, 'NOT_FOUND', 'Bazaar Day not found'); return d }
const myBooth = (s: Store, b: StoredBooth): MyBooth => ({ id: b.id, bazaarDayId: b.bazaarDayId, status: b.status, claimedAt: b.claimedAt, withdrawnAt: b.withdrawnAt, bazaarDay: summary(s, find(s, b.bazaarDayId)) })
const run = <T,>(fn: (s: Store) => T): Promise<T> => { try { const s = load(), out = fn(s); save(); return reply(out) } catch (e) { return Promise.reject(e) } }

// ---------- Seller (My Shop Dashboard) ----------
export const mockBazaarDays = {
  /** Published and cancelled Bazaar Days in an ET month; drafts never reach sellers. */
  month: (key: string) => run((s) => s.days.filter((d) => d.status !== 'draft' && monthKey(new Date(d.startsAt)) === key)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((d) => publicDay(s, d))),
  next: () => run((s) => {
    const d = s.days.filter((x) => x.status === 'published' && phaseAt(x) !== 'ended').sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
    if (!d) throw fail(404, 'NOT_FOUND', 'No upcoming Bazaar Day')
    return publicDay(s, d)
  }),
  detail: (idOrSlug: string) => run((s) => {
    const d = find(s, idOrSlug)
    if (d.status === 'draft') throw fail(404, 'NOT_FOUND', 'Bazaar Day not found')
    return { ...publicDay(s, d), booths: s.booths.filter((b) => b.bazaarDayId === d.id && b.status === 'claimed').map(({ shopName, shopSlug, city, state }) => ({ shopName, shopSlug, city, state, logo: null })) }
  }),
  claim: (id: string) => run((s) => {
    const d = find(s, id), mine = s.booths.find((b) => b.bazaarDayId === d.id && b.mine)
    const st = claimState(publicDay(s, d), { mine: mine ? myBooth(s, mine) : null, shopApproved: true })
    if (st.kind !== 'claimable') {
      const code = st.kind === 'claimed' ? 'BOOTH_ALREADY_CLAIMED' : { full: 'BAZAAR_FULL', closed: 'CLAIMING_CLOSED', started: 'BAZAAR_STARTED', ended: 'BAZAAR_STARTED', cancelled: 'BAZAAR_NOT_PUBLISHED', shop: 'SHOP_NOT_APPROVED' }[st.reason]
      throw fail(code === 'SHOP_NOT_APPROVED' ? 403 : 409, code, 'This booth can no longer be claimed.')
    }
    if (d.status !== 'published') throw fail(409, 'BAZAAR_NOT_PUBLISHED', 'This Bazaar Day is not open for booths.')
    const now = new Date().toISOString()
    if (mine) Object.assign(mine, { status: 'claimed', claimedAt: now, withdrawnAt: null, removedReason: null }) // re-claim reuses the row
    else s.booths.push({ id: 'bb_mine_' + d.id, bazaarDayId: d.id, ...MY_SHOP, status: 'claimed', claimedAt: now, withdrawnAt: null, removedReason: null, mine: true })
    return myBooth(s, s.booths.find((b) => b.bazaarDayId === d.id && b.mine)!)
  }),
  withdraw: (id: string) => run((s) => {
    const d = find(s, id), mine = s.booths.find((b) => b.bazaarDayId === d.id && b.mine)
    if (!mine || mine.status !== 'claimed') throw fail(404, 'NOT_FOUND', 'You have no booth at this Bazaar Day')
    if (phaseAt(d) !== 'upcoming') throw fail(409, 'BAZAAR_STARTED', 'This booth can no longer be withdrawn.')
    Object.assign(mine, { status: 'withdrawn', withdrawnAt: new Date().toISOString() })
    return myBooth(s, mine)
  }),
  myBooths: () => run((s) => s.booths.filter((b) => b.mine).map((b) => myBooth(s, b))),
}

// ---------- Marketplace Admin ----------
const checkInput = (s: Store, input: BazaarDayInput, selfId: string | null, existing?: AdminBazaarDay) => {
  const details: { field: string; message: string }[] = []
  if (s.days.some((d) => d.slug === input.slug && d.id !== selfId)) details.push({ field: 'slug', message: 'Another Bazaar Day already uses this web address.' })
  if (Date.parse(input.endsAt) <= Date.parse(input.startsAt)) details.push({ field: 'endsAt', message: 'The end must be after the start.' })
  if (!(input.capacity > 0)) details.push({ field: 'capacity', message: 'Capacity must be at least 1.' })
  if (input.claimClosesAt && Date.parse(input.claimClosesAt) > Date.parse(input.startsAt)) details.push({ field: 'claimClosesAt', message: 'The claim deadline must be before the start.' })
  if (existing) { const claimed = view(s, existing).claimedCount; if (input.capacity < claimed) details.push({ field: 'capacity', message: `${claimed} booths are already claimed.` }) }
  if (details.length) throw fail(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', details)
}

export const mockAdminBazaarDays = {
  list: (query: { month: string; status?: string | null }) => run((s) => s.days
    .filter((d) => monthKey(new Date(d.startsAt)) === query.month && (!query.status || d.status === query.status))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((d) => view(s, d))),
  get: (id: string) => run((s) => view(s, find(s, id))),
  create: (input: BazaarDayInput) => run((s) => {
    checkInput(s, input, null)
    const d: AdminBazaarDay = { ...input, id: 'bd_new_' + (++s.seq) + '_' + Date.now().toString(36), status: 'draft', phase: 'upcoming', claimedCount: 0, cancelReason: null, createdBy: 'usr_fx_superadmin' }
    s.days.push(d)
    return view(s, d)
  }),
  update: (id: string, input: BazaarDayInput) => run((s) => {
    const d = find(s, id)
    if (d.status === 'cancelled') throw fail(409, 'CONFLICT', 'A cancelled Bazaar Day can’t be edited.')
    checkInput(s, input, d.id, d)
    Object.assign(d, input)
    return view(s, d)
  }),
  publish: (id: string) => run((s) => {
    const d = find(s, id)
    if (!canTransition(d.status, 'published')) throw fail(409, 'CONFLICT', `A ${d.status} Bazaar Day can’t be published.`)
    d.status = 'published'
    return view(s, d)
  }),
  cancel: (id: string, reason: string) => run((s) => {
    const d = find(s, id)
    if (!reason.trim()) throw fail(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', [{ field: 'reason', message: 'Enter a reason.' }])
    if (!canTransition(d.status, 'cancelled')) throw fail(409, 'CONFLICT', 'This Bazaar Day is already cancelled.')
    d.status = 'cancelled'; d.cancelReason = reason.trim()
    return view(s, d)
  }),
  booths: (id: string) => run((s) => { const d = find(s, id); return s.booths.filter((b) => b.bazaarDayId === d.id).map(({ mine: _m, ...b }) => b).sort((a, b) => a.claimedAt.localeCompare(b.claimedAt)) }),
  removeBooth: (id: string, boothId: string, reason: string) => run((s) => {
    const d = find(s, id), b = s.booths.find((x) => x.id === boothId && x.bazaarDayId === d.id)
    if (!b) throw fail(404, 'NOT_FOUND', 'Booth not found')
    if (!reason.trim()) throw fail(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', [{ field: 'reason', message: 'Enter a reason.' }])
    if (b.status !== 'claimed') throw fail(409, 'CONFLICT', 'This booth was already withdrawn.')
    Object.assign(b, { status: 'withdrawn', withdrawnAt: new Date().toISOString(), removedReason: reason.trim() })
    const { mine: _m, ...out } = b
    return out
  }),
}
