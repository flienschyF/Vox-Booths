'use client'
// Shopping bag. The bag only stores what the buyer chose (product, variant,
// personalization, quantity, delivery choice per shop). Prices, shipping, tax and
// totals always come from the API quote — never from values cached in the browser.
//
// The bag is read from localStorage after mount, not during the first render, so the
// server HTML and the first client render match (no hydration error). `ready` turns true
// once the stored bag has been read; screens that depend on the contents wait for it.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export interface BagLine { productId: string; slug: string; variant: string | null; personalization: string | null; quantity: number; key: string }
type Delivery = Record<string, 'ship' | 'pickup'>
interface Bag { items: BagLine[]; delivery: Delivery }
interface CartValue {
  ready: boolean
  items: BagLine[]
  delivery: Delivery
  count: number
  add: (line: Omit<BagLine, 'key'>) => void
  setQuantity: (key: string, quantity: number) => void
  remove: (key: string) => void
  setDelivery: (shopId: string, method: 'ship' | 'pickup') => void
  clear: () => void
  /** Payload accepted by api.checkout.quote / api.orders.create */
  payload: { productId: string; variant: string | null; personalization: string | null; quantity: number }[]
}

const KEY = 'voxbazaar-bag-v2'
const EMPTY: Bag = { items: [], delivery: {} }
const CartContext = createContext<CartValue | null>(null)
const lineKey = (l: Pick<BagLine, 'productId' | 'variant' | 'personalization'>) => [l.productId, l.variant || '', (l.personalization || '').trim()].join('|')

const read = (): Bag => {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && Array.isArray(v.items)) return v } catch {}
  return EMPTY
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [bag, setBag] = useState<Bag>(EMPTY)
  const [ready, setReady] = useState(false)
  useEffect(() => { setBag(read()); setReady(true) }, [])
  useEffect(() => { if (ready) try { localStorage.setItem(KEY, JSON.stringify(bag)) } catch {} }, [bag, ready])

  const add = useCallback((line: Omit<BagLine, 'key'>) => setBag((b) => {
    const k = lineKey(line), found = b.items.find((x) => lineKey(x) === k)
    const items = found ? b.items.map((x) => (lineKey(x) === k ? { ...x, quantity: Math.min(99, x.quantity + line.quantity) } : x)) : [...b.items, { ...line, key: k }]
    return { ...b, items }
  }), [])
  const setQuantity = useCallback((key: string, quantity: number) => setBag((b) => ({ ...b, items: quantity <= 0 ? b.items.filter((x) => x.key !== key) : b.items.map((x) => (x.key === key ? { ...x, quantity: Math.min(99, quantity) } : x)) })), [])
  const remove = useCallback((key: string) => setBag((b) => ({ ...b, items: b.items.filter((x) => x.key !== key) })), [])
  const setDelivery = useCallback((shopId: string, method: 'ship' | 'pickup') => setBag((b) => ({ ...b, delivery: { ...b.delivery, [shopId]: method } })), [])
  const clear = useCallback(() => setBag(EMPTY), [])

  const value = useMemo<CartValue>(() => ({
    ready, items: bag.items, delivery: bag.delivery, count: bag.items.reduce((a, x) => a + x.quantity, 0),
    add, setQuantity, remove, setDelivery, clear,
    payload: bag.items.map(({ productId, variant, personalization, quantity }) => ({ productId, variant: variant || null, personalization: personalization || null, quantity })),
  }), [bag, ready, add, setQuantity, remove, setDelivery, clear])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export const useCart = () => {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('CartProvider is missing')
  return ctx
}
