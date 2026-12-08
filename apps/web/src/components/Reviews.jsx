'use client'
import { useState } from 'react'
import { Star, BadgeCheck } from 'lucide-react'
import { formatDate } from '../lib/format'

export function Stars({ value, size = 14, label = true, count }) {
  if (value == null) return null
  const full = Math.round(value)
  return <span className="vb-stars" aria-label={`Rated ${value} out of 5${count != null ? `, ${count} reviews` : ''}`}>
    {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} fill={i <= full ? 'currentColor' : 'none'} aria-hidden="true" />)}
    {label && <b>{Number(value).toFixed(1)}</b>}{count != null && <small>({count})</small>}
  </span>
}

export function StarInput({ value, onChange }) {
  const [hover, setHover] = useState(0)
  return <div className="vb-star-input" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
    {[1, 2, 3, 4, 5].map((i) => <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? 's' : ''}`}
      onMouseEnter={() => setHover(i)} onClick={() => onChange(i)}><Star size={24} fill={i <= (hover || value) ? 'currentColor' : 'none'} /></button>)}
  </div>
}

export function VerifiedBadge({ compact = false }) {
  return <span className="vb-verified" title="VoxBooths verified this seller’s identity and business details"><BadgeCheck size={compact ? 13 : 15} /> {compact ? 'Verified' : 'Verified seller'}</span>
}

export function ReviewList({ reviews, showProduct = false, empty = 'No reviews yet.' }) {
  if (!reviews?.length) return <p className="vb-muted-note">{empty}</p>
  return <ul className="vb-review-list">{reviews.map((r) => <li key={r.id}>
    <div className="vb-review-head"><Stars value={r.rating} label={false} /><b>{r.authorName}</b><small>{formatDate(r.createdAt)} · Verified purchase</small></div>
    {showProduct && r.productTitle && <small className="vb-review-product">{r.productTitle}</small>}
    {r.body && <p>{r.body}</p>}
    {r.reply && <div className="vb-review-reply"><b>Reply from the maker</b><p>{r.reply}</p></div>}
  </li>)}</ul>
}
