'use client'
// Shopping bag. The bag only stores what the buyer chose (product, variant,
// personalization, quantity, delivery choice per shop). Prices, shipping, tax and
// totals always come from the API quote — never from values cached in the browser.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const KEY = 'voxbazaar-bag-v2'
const CartContext = createContext(null)
const lineKey = (l) => [l.productId, l.variant || '', (l.personalization || '').trim()].join('|')

const read = () => {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && Array.isArray(v.items)) return v } catch {}
  return { items: [], delivery: {} }
}

export function CartProvider({ children }) {
  const [bag, setBag] = useState(read)
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(bag)) } catch {} }, [bag])

  const add = useCallback((line) => setBag((b) => {
    const k = lineKey(line), found = b.items.find((x) => lineKey(x) === k)
    const items = found ? b.items.map((x) => (lineKey(x) === k ? { ...x, quantity: Math.min(99, x.quantity + line.quantity) } : x)) : [...b.items, { ...line, key: k }]
    return { ...b, items }
  }), [])
  const setQuantity = useCallback((key, quantity) => setBag((b) => ({ ...b, items: quantity <= 0 ? b.items.filter((x) => x.key !== key) : b.items.map((x) => (x.key === key ? { ...x, quantity: Math.min(99, quantity) } : x)) })), [])
  const remove = useCallback((key) => setBag((b) => ({ ...b, items: b.items.filter((x) => x.key !== key) })), [])
  const setDelivery = useCallback((shopId, method) => setBag((b) => ({ ...b, delivery: { ...b.delivery, [shopId]: method } })), [])
  const clear = useCallback(() => setBag({ items: [], delivery: {} }), [])

  const value = useMemo(() => ({
    items: bag.items, delivery: bag.delivery, count: bag.items.reduce((a, x) => a + x.quantity, 0),
    add, setQuantity, remove, setDelivery, clear,
    /** Payload accepted by api.checkout.quote / api.orders.create */
    payload: bag.items.map(({ productId, variant, personalization, quantity }) => ({ productId, variant: variant || null, personalization: personalization || null, quantity })),
  }), [bag, add, setQuantity, remove, setDelivery, clear])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export const useCart = () => {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('CartProvider is missing')
  return ctx
}
