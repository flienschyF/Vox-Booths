// The ONE place My Shop Dashboard gets Bazaar Day data from. Pages import from here, never from the API or the mock.
//
// Until PR #118 (Bazaar Day API) merges, SOURCE is the in-memory mock. To switch to the real API, change the one
// line marked SWITCH below to `const SOURCE: Source = apiSource`; the shapes and functions stay the same.
import { api } from '../api'
import { mockBazaarDays } from './mocks/bazaarDays'
import type { BazaarDay, MyBooth } from './bazaarDayRules'
import { addMonths, monthKey } from './bazaarDayRules'

export * from './bazaarDayRules'

interface Source {
  month(key: string): Promise<BazaarDay[]>
  next(): Promise<BazaarDay>
  detail(idOrSlug: string): Promise<BazaarDay & { booths: { shopName: string; shopSlug: string; city: string; state: string; logo: string | null }[] }>
  claim(id: string): Promise<MyBooth>
  withdraw(id: string): Promise<MyBooth>
  myBooths(): Promise<MyBooth[]>
}

/** The planned endpoints (docs: PR #118; contract: tests/contract/bazaar-days.planned.json). */
const apiSource: Source = {
  month: (key) => api.bazaarDays.month(key),
  next: () => api.bazaarDays.next(),
  detail: (idOrSlug) => api.bazaarDays.detail(idOrSlug),
  claim: (id) => api.bazaarDays.claim(id),
  withdraw: (id) => api.bazaarDays.withdraw(id),
  myBooths: () => api.bazaarDays.myBooths(),
}
void apiSource

// SWITCH: replace mockBazaarDays with apiSource once #118 is merged and deployed.
const SOURCE: Source = mockBazaarDays

/** GET /api/bazaar-days?month=YYYY-MM (America/New_York month). */
export const getBazaarDays = (month: string) => SOURCE.month(month)
/** GET /api/bazaar-days/next (404 when none). */
export const getNextBazaarDay = () => SOURCE.next()
/** GET /api/bazaar-days/:idOrSlug, with claimed booths (public shop info only). */
export const getBazaarDay = (idOrSlug: string) => SOURCE.detail(idOrSlug)
/** POST /api/bazaar-days/:id/booths: claim a booth for the caller's own shop. */
export const claimBooth = (id: string) => SOURCE.claim(id)
/** DELETE /api/bazaar-days/:id/booths/mine: withdraw the caller's own booth (before the day starts). */
export const withdrawBooth = (id: string) => SOURCE.withdraw(id)
/** GET /api/me/bazaar-booths: the caller's own booths. */
export const getMyBooths = () => SOURCE.myBooths()

export interface SellerBazaarData {
  months: { key: string; days: BazaarDay[] }[]
  myBooths: MyBooth[]
  shopApproved: boolean
}

/** Everything the seller page needs: this month and next (ET), the seller's booths, and whether the shop may claim. */
export async function loadSellerBazaarDays(now: Date = new Date()): Promise<SellerBazaarData> {
  const first = monthKey(now), second = addMonths(first, 1)
  const [a, b, myBooths, shop] = await Promise.all([getBazaarDays(first), getBazaarDays(second), getMyBooths(), api.seller.shop()])
  return { months: [{ key: first, days: a }, { key: second, days: b }], myBooths, shopApproved: shop?.status === 'approved' }
}
