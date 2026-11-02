'use client'
import { AlertCircle, RefreshCw, Search, WifiOff } from 'lucide-react'
import { formatCents } from '../lib/format'

export function LoadingGrid({ count = 8 }) {
  return <div className="vb-skeleton-grid" aria-label="Loading" aria-live="polite">{Array.from({ length: count }, (_, i) => <div className="vb-skeleton" key={i}><div /><span /><small /></div>)}</div>
}

export function LoadingBlock({ label = 'Loading…' }) {
  return <div className="vb-app-loading" role="status" aria-live="polite"><span className="vb-spinner" aria-hidden="true" />{label}</div>
}

export function ErrorState({ error, onRetry, title }) {
  const offline = error?.code === 'NETWORK_ERROR'
  const notFound = error?.status === 404
  return <div className="vb-message" role="alert">
    {offline ? <WifiOff size={35} /> : notFound ? <Search size={35} /> : <AlertCircle size={35} />}
    <h2>{title || (offline ? 'You appear to be offline' : notFound ? 'We couldn’t find that' : 'Something went wrong')}</h2>
    <p>{error?.message || 'Please try again in a moment.'}</p>
    {notFound ? <a className="vb-button" href="/products">Browse the marketplace</a> : onRetry && <button className="vb-button" onClick={onRetry}><RefreshCw size={17} /> Try again</button>}
  </div>
}

export function EmptyState({ icon: Icon = Search, title, body, action }) {
  return <div className="vb-message"><Icon size={34} /><h2>{title}</h2>{body && <p>{body}</p>}{action}</div>
}

/** Renders loading / error / content for a useResource() result. */
export function Async({ resource, loading, children, errorTitle }) {
  if (resource.loading && !resource.data) return loading || <LoadingBlock />
  if (resource.error) return <ErrorState error={resource.error} onRetry={resource.reload} title={errorTitle} />
  return children(resource.data)
}

export function Price({ cents, compareAtCents, from = false, className = 'vb-price' }) {
  return <div className={className}>
    {from && <span className="vb-price-from">From </span>}{formatCents(cents)}
    {compareAtCents != null && compareAtCents > cents && <s className="vb-price-was">{formatCents(compareAtCents)}</s>}
  </div>
}

export function FieldError({ message, id }) {
  return message ? <small className="vb-field-error" id={id} role="alert">{message}</small> : null
}

export function FormAlert({ error, success }) {
  if (success) return <div className="vb-form-success" role="status">{success}</div>
  if (!error) return null
  return <div className="vb-form-error" role="alert">{error.message || String(error)}</div>
}

const STATUS_LABEL = {
  awaiting_shipment: 'Awaiting shipment', shipped: 'Shipped', delivered: 'Delivered', preparing_pickup: 'Preparing for pickup', ready_for_pickup: 'Ready for pickup',
  picked_up: 'Picked up', cancelled: 'Cancelled', refunded: 'Refunded', partially_refunded: 'Partially refunded', pending: 'Pending review', approved: 'Approved', rejected: 'Rejected',
  suspended: 'Suspended', published: 'Published', draft: 'Draft', removed: 'Removed', not_started: 'Not started', submitted: 'Submitted', verified: 'Verified',
  not_connected: 'Not connected', active: 'Active', open: 'Open', resolved: 'Resolved', dismissed: 'Dismissed',
}
export const statusLabel = (s) => STATUS_LABEL[s] || s
