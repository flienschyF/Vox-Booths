'use client'
// Marketplace Admin › Listings › Photos: replace, add, remove or reorder a seller's listing photos.
// Saved with PATCH /api/admin/products/:id { images } (products:moderate). The API records the change in the
// audit log and emails the seller. The first photo is the main one (cards, product page, link previews).
import { useState } from 'react'
import { Star } from 'lucide-react'
import { api } from '../api'
import { FormAlert } from '../components/ui'
import { ImageUploadBox } from './ImageUploadBox'
import { SidePanel } from './ui'

const MAX = 8

export function ListingPhotosPanel({ p, onClose, onSaved }: { p: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const [photos, setPhotos] = useState<string[]>(p.images || [])
  const [busy, setBusy] = useState(false), [error, setError] = useState<any>(null)
  const changed = JSON.stringify(photos) !== JSON.stringify(p.images || [])
  const setAt = (i: number, url: string) => setPhotos((list) => (url ? list.map((x, j) => (j === i ? url : x)) : list.filter((_, j) => j !== i)))
  const makeMain = (i: number) => setPhotos((list) => [list[i], ...list.filter((_, j) => j !== i)])
  const save = async () => {
    setBusy(true); setError(null)
    try {
      await api.admin.setProductPhotos(p.id, photos)
      onSaved(`Photos of “${p.title}” saved (${photos.length}). The seller was emailed and the change is in the audit log.`)
    } catch (e) { setError(e); setBusy(false) }
  }
  return <SidePanel title={`Photos · ${p.title}`} subtitle={`${p.shop?.name || 'Seller'} · ${photos.length} of ${MAX}`} onClose={onClose}
    footer={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" className="vbx-btn-outline" onClick={onClose}>Cancel</button>
      <button type="button" className="vbx-btn" disabled={!changed || busy} onClick={save}>{busy ? 'Saving…' : 'Save photos'}</button>
    </div>}>
    <p className="m-0 rounded-xl bg-canvas px-3 py-2.5 text-[13px] text-muted">This is the seller’s listing. Saving changes its photos on the marketplace right away, emails the seller and is recorded in the audit log. The first photo is the main one.</p>
    {error && <div className="mt-3"><FormAlert error={error} /></div>}
    <ul className="m-0 mt-4 grid list-none grid-cols-2 gap-x-3 gap-y-4 p-0">
      {photos.map((url, i) => <li key={url + i} className="flex flex-col gap-1.5">
        <ImageUploadBox label={i === 0 ? 'Main photo' : `Photo ${i + 1}`} value={url} onChange={(next) => setAt(i, next)} frameClassName="aspect-square" maxEdge={2000} />
        {i > 0 && <button type="button" onClick={() => makeMain(i)} className="btn-reset inline-flex min-h-9 items-center gap-1 self-start rounded-lg px-2 text-[13px] font-semibold text-vb-link hover:bg-vb-wash">
          <Star size={14} aria-hidden="true" />Make main<span className="sr-only"> photo (photo {i + 1})</span>
        </button>}
      </li>)}
      {photos.length < MAX && <li>
        <ImageUploadBox label="Add a photo" value="" onChange={(url) => url && setPhotos((list) => [...list, url].slice(0, MAX))} frameClassName="aspect-square" maxEdge={2000}
          hint="JPG, PNG or WebP. Optimised before upload." />
      </li>}
    </ul>
    {!photos.length && <p className="m-0 mt-3 text-[13px] text-warn">Without photos the listing shows a placeholder. Add at least one before saving if you can.</p>}
  </SidePanel>
}
