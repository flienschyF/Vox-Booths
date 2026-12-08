'use client'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from '../api'
import { tokenStore, authGeneration } from '../api/client'

const SessionContext = createContext(null)

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [logoutError, setLogoutError] = useState(null)

  useEffect(() => {
    let alive = true
    const version = authGeneration()
    api.auth.restore().then((u) => { if (alive && version === authGeneration()) setUser(u || null) }).finally(() => alive && setReady(true))
    const off = tokenStore.onAuthLost(() => setUser(null))
    return () => { alive = false; off() }
  }, [])

  const login = useCallback(async (body) => { const u = await api.auth.login(body); setUser(u); return u }, [])
  const register = useCallback(async (body) => { const u = await api.auth.register(body); setUser(u); return u }, [])
  const logout = useCallback(async () => { setLogoutError(null); try { await api.auth.logout(); return true } catch (e) { setLogoutError(e); return false } finally { setUser(null) } }, [])
  const refreshUser = useCallback(async () => { const version = authGeneration(); const u = await api.auth.me().catch(() => null); if (version === authGeneration()) setUser(u); return u }, [])

  return <SessionContext.Provider value={{ user, ready, login, register, logout, refreshUser, setUser }}>{logoutError && <div role="alert" className="vb-message">Sign-out could not reach VoxBooths. Retry before leaving a shared device. <button type="button" onClick={() => logout()}>Retry sign out</button></div>}{children}</SessionContext.Provider>
}

export const useSession = () => {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('SessionProvider is missing')
  return ctx
}
