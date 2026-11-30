'use client'
import type { ComponentType, ReactNode } from 'react'
import { AlertCircle, LockKeyhole, LogIn, RefreshCw, Search, WifiOff } from 'lucide-react'
import { formatCents } from '../lib/format'
import { navigate } from '../lib/router'
import type { Resource } from '../lib/useResource'
import { describeError, isStaffReauth, SIGN_IN_AGAIN, STAFF_REAUTH_MESSAGE, staffSignInPath } from '../lib/errorDisplay'

// Read at click time (not during render) so no Suspense boundary is needed for search params.
const signInAgain = () => navigate(staffSignInPath(typeof window === 'undefined' ? null : window.location.pathname + window.location.search))

export function LoadingGrid({ count = 8 }: { count?: number }) {
  return <div className="vb-skeleton-grid" aria-label="Loading" aria-live="polite">{Array.from({ length: count }, (_, i) => <div className="vb-skeleton" key={i}><div /><span /><small /></div>)}</div>
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return <div className="vb-app-loading" role="status" aria-live="polite"><span className="vb-spinner" aria-hidden="true" />{label}</div>
}

export function ErrorState({ error, onRetry, title }: { error: any; onRetry?: () => void; title?: string }) {
  const view = describeError(error, title)
  const Icon = view.kind === 'offline' ? WifiOff : view.kind === 'not-found' ? Search : view.kind === 'staff-reauth' || view.kind === 'forbidden' ? LockKeyhole : AlertCircle
  return <div className="vb-message" role="alert">
    <Icon size={35} />
    <h2>{view.title}</h2>
    <p>{view.message}</p>
    {view.action === 'sign-in' ? <button type="button" className="vb-button" onClick={signInAgain}><LogIn size={17} /> {SIGN_IN_AGAIN}</button>
      : view.action === 'browse' ? <a className="vb-button" href="/products">Browse the marketplace</a>
      : view.action === 'retry' && onRetry && <button className="vb-button" onClick={onRetry}><RefreshCw size={17} /> Try again</button>}
  </div>
}

export function EmptyState({ icon: Icon = Search, title, body, action }: { icon?: ComponentType<any>; title: ReactNode; body?: ReactNode; action?: ReactNode }) {
  return <div className="vb-message"><Icon size={34} /><h2>{title}</h2>{body && <p>{body}</p>}{action}</div>
}

/** Renders loading / error / content for a useResource() result. */
export function Async<T>({ resource, loading, children, errorTitle }: { resource: Resource<T>; loading?: ReactNode; errorTitle?: string; children: (data: T) => ReactNode }): ReactNode {
  if (resource.loading && !resource.data) return loading || <LoadingBlock />
  if (resource.error) return <ErrorState error={resource.error} onRetry={resource.reload} title={errorTitle} />
  return children(resource.data as T)
}

export function Price({ cents, compareAtCents, from = false, className = 'vb-price' }: { cents: number; compareAtCents?: number | null; from?: boolean; className?: string }) {
  return <div className={className}>
    {from && <span className="vb-price-from">From </span>}{formatCents(cents)}
    {compareAtCents != null && compareAtCents > cents && <s className="vb-price-was">{formatCents(compareAtCents)}</s>}
  </div>
}

export function FieldError({ message, id }: { message?: string; id?: string }) {
  return message ? <small className="vb-field-error" id={id} role="alert">{message}</small> : null
}

export function FormAlert({ error, success }: { error?: any; success?: ReactNode }) {
  if (success) return <div className="vb-form-success" role="status">{success}</div>
  if (!error) return null
  // Same message and button as the Users page (adminUserChangeError), so staff see one version.
  if (isStaffReauth(error)) return <div className="vb-form-error" role="alert">{STAFF_REAUTH_MESSAGE} <button type="button" onClick={signInAgain}>{SIGN_IN_AGAIN}</button></div>
  return <div className="vb-form-error" role="alert">{error.message || String(error)}</div>
}

const STATUS_LABEL: Record<string, string> = {
  awaiting_shipment: 'Awaiting shipment', shipped: 'Shipped', delivered: 'Delivered', preparing_pickup: 'Preparing for pickup', ready_for_pickup: 'Ready for pickup',
  picked_up: 'Picked up', cancelled: 'Cancelled', refunded: 'Refunded', partially_refunded: 'Partially refunded', pending: 'Pending review', approved: 'Approved', rejected: 'Rejected',
  suspended: 'Suspended', published: 'Published', draft: 'Draft', removed: 'Removed', not_started: 'Not started', submitted: 'Submitted', verified: 'Verified',
  not_connected: 'Not connected', active: 'Active', open: 'Open', resolved: 'Resolved', dismissed: 'Dismissed',
}
export const statusLabel = (s: string) => STATUS_LABEL[s] || s
