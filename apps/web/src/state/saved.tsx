'use client'
// Saved items (wishlist). Kept per browser for now; a /api/account/saved endpoint
// can replace this in Phase 2 without changing the components that use it.
// Read after mount (not during the first render) so server and client HTML match.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

interface SavedValue { ready: boolean; ids: string[]; toggle: (slug: string) => void; has: (slug: string) => boolean }

const KEY = 'voxbazaar-saved-v2'
const SavedContext = createContext<SavedValue | null>(null)

export function SavedProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(v)) setIds(v) } catch {} setReady(true) }, [])
  useEffect(() => { if (ready) try { localStorage.setItem(KEY, JSON.stringify(ids)) } catch {} }, [ids, ready])
  const toggle = useCallback((slug: string) => setIds((list) => (list.includes(slug) ? list.filter((x) => x !== slug) : [slug, ...list])), [])
  return <SavedContext.Provider value={{ ready, ids, toggle, has: (slug) => ids.includes(slug) }}>{children}</SavedContext.Provider>
}

export const useSaved = () => {
  const ctx = useContext(SavedContext)
  if (!ctx) throw new Error('SavedProvider is missing')
  return ctx
}
