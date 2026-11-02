'use client'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from '../api'
import { tokenStore } from '../api/client'

const SessionContext = createContext(null)

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    api.auth.restore().then((u) => { if (alive) setUser(u || null) }).finally(() => alive && setReady(true))
    const off = tokenStore.onAuthLost(() => setUser(null))
    return () => { alive = false; off() }
  }, [])

  const login = useCallback(async (body) => { const u = await api.auth.login(body); setUser(u); return u }, [])
  const register = useCallback(async (body) => { const u = await api.auth.register(body); setUser(u); return u }, [])
  const logout = useCallback(async () => { try { await api.auth.logout() } finally { setUser(null) } }, [])
  const refreshUser = useCallback(async () => { const u = await api.auth.me().catch(() => null); setUser(u); return u }, [])

  return <SessionContext.Provider value={{ user, ready, login, register, logout, refreshUser, setUser }}>{children}</SessionContext.Provider>
}

export const useSession = () => {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('SessionProvider is missing')
  return ctx
}
