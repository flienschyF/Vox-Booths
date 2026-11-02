import { fail } from './http'

// Which shop statuses may use each seller capability. Reads stay open to every status so sellers can still see
// their shop, listings, orders and payouts. Pending shops keep the existing onboarding path (add listings, which stay
// hidden until approval, and connect payouts), as the application email describes. Only approved shops fulfil
// orders or receive transfers; open orders of a suspended or rejected shop are handled by Marketplace Admin.
export const SHOP_ACCESS = {
  read: ['approved', 'pending', 'rejected', 'suspended'],
  listings: ['approved', 'pending'],
  payouts: ['approved', 'pending'],
  fulfillment: ['approved'],
  transfers: ['approved'],
} as const
export type ShopAccess = keyof typeof SHOP_ACCESS

const REASON: Record<string, string> = {
  pending: 'Your shop is still under review.',
  rejected: 'Your shop application was not approved.',
  suspended: 'Your shop is suspended.',
}

export const shopAllows = (status: string | null | undefined, access: ShopAccess) => (SHOP_ACCESS[access] as readonly string[]).includes(String(status))

export function assertShopAccess(status: string | null | undefined, access: ShopAccess) {
  if (!shopAllows(status, access)) fail(403, 'SHOP_NOT_ACTIVE', `${REASON[String(status)] || 'Your shop is not active.'} This action isn’t available right now.`)
}
