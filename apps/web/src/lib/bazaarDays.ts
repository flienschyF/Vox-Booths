// The ONE place My Shop Dashboard gets Bazaar Day data from. Pages import from here, never from the API or the mock.
//
// Until PR #118 (Bazaar Day API) merges, the seller and Marketplace Admin functions use the mock. To switch to the
// real API, set USE_API (the line marked SWITCH below) to true; the shapes and functions stay the same.
import { api } from '../api'
import { mockAdminBazaarDays, mockBazaarDays } from './mocks/bazaarDays'
import type { BazaarDay, MyBooth } from './bazaarDayRules'
import { addMonths, monthKey } from './bazaarDayRules'

export * from './bazaarDayRules'
export * from './bazaarDayAdminRules'
import type { AdminBazaarDay, AdminBooth, BazaarDayInput } from './bazaarDayAdminRules'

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

interface AdminSource {
  list(query: { month: string; status?: string | null }): Promise<AdminBazaarDay[]>
  get(id: string): Promise<AdminBazaarDay>
  create(input: BazaarDayInput): Promise<AdminBazaarDay>
  update(id: string, input: BazaarDayInput): Promise<AdminBazaarDay>
  publish(id: string): Promise<AdminBazaarDay>
  cancel(id: string, reason: string): Promise<AdminBazaarDay>
  booths(id: string): Promise<AdminBooth[]>
  removeBooth(id: string, boothId: string, reason: string): Promise<AdminBooth>
}

/** The planned Marketplace Admin endpoints (api.admin.* in src/api/http.js). */
const adminApiSource: AdminSource = {
  list: (query) => api.admin.bazaarDays(query),
  get: (id) => api.admin.bazaarDay(id),
  create: (input) => api.admin.createBazaarDay(input),
  update: (id, input) => api.admin.updateBazaarDay(id, input),
  publish: (id) => api.admin.setBazaarDayStatus(id, { status: 'published' }),
  cancel: (id, reason) => api.admin.setBazaarDayStatus(id, { status: 'cancelled', reason }),
  booths: (id) => api.admin.bazaarDayBooths(id),
  removeBooth: (id, boothId, reason) => api.admin.removeBazaarDayBooth(id, boothId, { status: 'withdrawn', reason }),
}

// SWITCH: once #118 is merged and deployed, set USE_API to true. That is the only change needed.
const USE_API = false
const SOURCE: Source = USE_API ? apiSource : mockBazaarDays
const ADMIN: AdminSource = USE_API ? adminApiSource : mockAdminBazaarDays

/** GET /api/admin/bazaar-days?month=YYYY-MM[&status=] */
export const adminListBazaarDays = (query: { month: string; status?: string | null }) => ADMIN.list(query)
/** GET /api/admin/bazaar-days/:id */
export const adminGetBazaarDay = (id: string) => ADMIN.get(id)
/** POST /api/admin/bazaar-days (created as a draft) */
export const adminCreateBazaarDay = (input: BazaarDayInput) => ADMIN.create(input)
/** PUT /api/admin/bazaar-days/:id */
export const adminUpdateBazaarDay = (id: string, input: BazaarDayInput) => ADMIN.update(id, input)
/** PATCH /api/admin/bazaar-days/:id { status: 'published' } */
export const adminPublishBazaarDay = (id: string) => ADMIN.publish(id)
/** PATCH /api/admin/bazaar-days/:id { status: 'cancelled', reason } */
export const adminCancelBazaarDay = (id: string, reason: string) => ADMIN.cancel(id, reason)
/** GET /api/admin/bazaar-days/:id/booths */
export const adminListBooths = (id: string) => ADMIN.booths(id)
/** PATCH /api/admin/bazaar-days/:id/booths/:boothId { status: 'withdrawn', reason } */
export const adminRemoveBooth = (id: string, boothId: string, reason: string) => ADMIN.removeBooth(id, boothId, reason)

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
