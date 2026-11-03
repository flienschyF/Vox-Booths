import { randomBytes } from 'node:crypto'
import { SHOPS } from './fixtures.js'

export interface SeedAccount {
  id: string; email: string; fullName: string; role: 'buyer' | 'seller' | 'admin'
  staff: 'moderator' | 'support' | 'super_admin' | null; shopId: string | null; password: string
}
export function prepareSeedAccounts(): SeedAccount[] {
  const buyer = (letter: string) => ({ id: 'usr_buyer_' + letter, email: 'buyer-' + letter + '@example.test',
    fullName: 'Synthetic Buyer ' + letter.toUpperCase(), role: 'buyer' as const, staff: null, shopId: null })
  const seller = (s: any, i: number) => ({ id: s.ownerId, email: 'seller-' + String.fromCharCode(97 + i) + '@example.test',
    fullName: 'Synthetic Seller ' + String.fromCharCode(65 + i), role: 'seller' as const, staff: null, shopId: s.id })
  const staff = (name: 'moderator' | 'support' | 'super_admin') => ({ id: 'usr_' + name, email: name + '@example.test',
    fullName: 'Synthetic ' + name, role: 'admin' as const, staff: name, shopId: null })
  // Buyer A/B, Seller A/B and all 3 staff roles are included.
  // Extra synthetic sellers retain the existing catalog fixture's ownership/FKs.
  return [buyer('a'), buyer('b'), ...SHOPS.map(seller), staff('moderator'), staff('support'), staff('super_admin')]
    .map(a => ({ ...a, password: 'Vb7!' + randomBytes(24).toString('base64url') }))
}
