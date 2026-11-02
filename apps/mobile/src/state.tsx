import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { api, clearSession, refreshSession, setAuthLostHandler } from './api'

// ---------------- Session ----------------
type User = { id: string; email: string; fullName: string; role: 'buyer' | 'seller' | 'admin'; staffRole: string | null; shopId: string | null }
const SessionCtx = createContext<any>(null)
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    setAuthLostHandler(() => setUser(null))
    refreshSession().then((u) => setUser(u)).finally(() => setReady(true))
  }, [])
  const login = useCallback(async (email: string, password: string) => { const u = await api.auth.login(email, password); setUser(u); return u }, [])
  const register = useCallback(async (b: any) => { const u = await api.auth.register(b); setUser(u); return u }, [])
  const logout = useCallback(async () => { await clearSession(); setUser(null) }, [])
  return <SessionCtx.Provider value={{ user, ready, login, register, logout, setUser }}>{children}</SessionCtx.Provider>
}
export const useSession = () => useContext(SessionCtx) as { user: User | null; ready: boolean; login: (e: string, p: string) => Promise<User>; register: (b: any) => Promise<User>; logout: () => Promise<void>; setUser: (u: User | null) => void }

// ---------------- Bag ----------------
export type Line = { key: string; productId: string; slug: string; title: string; image: string; variant: string | null; personalization: string | null; quantity: number }
const BAG_KEY = 'voxbazaar-bag-v3'
const CartCtx = createContext<any>(null)
export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Line[]>([])
  const [delivery, setDeliveryState] = useState<Record<string, 'ship' | 'pickup'>>({})
  const [loaded, setLoaded] = useState(false)
  useEffect(() => { AsyncStorage.getItem(BAG_KEY).then((v) => { if (v) { const s = JSON.parse(v); setItems(s.items || []); setDeliveryState(s.delivery || {}) } }).finally(() => setLoaded(true)) }, [])
  useEffect(() => { if (loaded) AsyncStorage.setItem(BAG_KEY, JSON.stringify({ items, delivery })).catch(() => {}) }, [items, delivery, loaded])
  const value = useMemo(() => ({
    items, delivery, count: items.reduce((a, l) => a + l.quantity, 0),
    payload: items.map(({ productId, variant, personalization, quantity }) => ({ productId, variant, personalization, quantity })),
    add: (l: Omit<Line, 'key'>) => setItems((list) => {
      const key = [l.productId, l.variant || '', (l.personalization || '').trim()].join('|')
      const found = list.find((x) => x.key === key)
      return found ? list.map((x) => (x.key === key ? { ...x, quantity: Math.min(99, x.quantity + l.quantity) } : x)) : [...list, { ...l, key }]
    }),
    setQuantity: (key: string, q: number) => setItems((list) => (q <= 0 ? list.filter((x) => x.key !== key) : list.map((x) => (x.key === key ? { ...x, quantity: Math.min(99, q) } : x)))),
    remove: (key: string) => setItems((list) => list.filter((x) => x.key !== key)),
    setDelivery: (shopId: string, m: 'ship' | 'pickup') => setDeliveryState((d) => ({ ...d, [shopId]: m })),
    clear: () => { setItems([]); setDeliveryState({}) },
  }), [items, delivery])
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>
}
export const useCart = () => useContext(CartCtx)

// ---------------- Data hook ----------------
export function useLoad<T = any>(loader: () => Promise<T>, deps: any[] = []) {
  const [state, setState] = useState<{ data: T | null; error: any; loading: boolean }>({ data: null, error: null, loading: true })
  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }))
    loader().then((data) => setState({ data, error: null, loading: false })).catch((error) => setState({ data: null, error, loading: false }))
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload() }, [reload])
  return { ...state, reload, setData: (fn: (d: T) => T) => setState((s) => ({ ...s, data: s.data ? fn(s.data) : s.data })) }
}
