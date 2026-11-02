'use client'
// Saved items (wishlist). Kept per browser for now; a /api/account/saved endpoint
// can replace this in Phase 2 without changing the components that use it.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'

const KEY = 'voxbazaar-saved-v2'
const SavedContext = createContext(null)

export function SavedProvider({ children }) {
  const [ids, setIds] = useState(() => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } })
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(ids)) } catch {} }, [ids])
  const toggle = useCallback((slug) => setIds((list) => (list.includes(slug) ? list.filter((x) => x !== slug) : [slug, ...list])), [])
  return <SavedContext.Provider value={{ ids, toggle, has: (slug) => ids.includes(slug) }}>{children}</SavedContext.Provider>
}

export const useSaved = () => useContext(SavedContext)
