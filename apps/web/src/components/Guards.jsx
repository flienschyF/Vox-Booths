'use client'
import { useEffect } from 'react'
import { useSession } from '../state/session'
import { useRoute, navigate } from '../lib/router'
import { LoadingBlock } from './ui'
import { DashboardShell } from '../dashboard/DashboardShell'

const loginFor = (pathname, params) => '/login?next=' + encodeURIComponent(pathname + (params.toString() ? '?' + params : ''))

/** Client-side guard. The API enforces the same rules; this only keeps people out of screens they can't use. */
export function RequireRole({ role, children }) {
  const { user, ready } = useSession()
  const { pathname, params } = useRoute()
  const allowed = user && (!role || user.role === role)
  useEffect(() => {
    if (!ready) return
    if (!user) navigate(loginFor(pathname, params), { replace: true })
    else if (role && user.role !== role) navigate(user.role === 'admin' ? '/admin' : user.role === 'seller' ? '/studio' : '/sell', { replace: true })
  }, [ready, user, role, pathname])
  if (!ready || !allowed) return <LoadingBlock label="Checking your account…" />
  return children
}

export function DashboardFrame({ admin = false, children }) {
  const { pathname } = useRoute()
  return <RequireRole role={admin ? 'admin' : 'seller'}><DashboardShell admin={admin} pathname={pathname}>{children}</DashboardShell></RequireRole>
}
