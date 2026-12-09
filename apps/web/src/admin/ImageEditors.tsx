'use client'
// Marketplace Admin side panels for images that belong to a record: a category tile, a listing's photos and a shop's
// logo and cover. Each follows the same steps as Site images: choose → preview → Save. Files are uploaded with
// POST /api/media; nothing changes on the website until Save. Removed images stay in storage, so order history and
// cached pages that still point at them keep working.
import { useState } from 'react'
import { ArrowLeft, ArrowRight, ImagePlus, Star, Trash2 } from 'lucide-react'
import { api } from '../api'
import { FormAlert } from '../components/ui'
import { SidePanel } from './ui'
import { ImageDropzone, usePendingImage } from './ImageDropzone'
import { ImageCheckError, prepareImage, uploadPrepared } from '../lib/imageUpload'

const HINT = 'JPG, PNG or WebP. Large photos are resized and optimized before upload.'
const Footer = ({ busy, dirty, onCancel, onSave, label = 'Save' }: { busy: boolean; dirty: boolean; onCancel: () => void; onSave: () => void; label?: string }) =>
  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
    <button type="button" className="vbx-btn-outline min-h-12" onClick={onCancel} disabled={busy}>Cancel</button>
    <button type="button" className="vbx-btn" onClick={onSave} disabled={busy || !dirty}>{busy ? 'Saving…' : label}</button>
  </div>

// ---------------- Category tile ----------------
export function CategoryImagePanel({ category: c, onClose, onSaved }: { category: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const img = usePendingImage({ minWidth: 400, maxWidth: 1200 })
  const [cleared, setCleared] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<any>(null)
  const preview = img.pending?.previewUrl ?? (cleared ? null : c.image || null)
  const save = async () => {
    setBusy(true); setError(null)
    try {
      const image = img.pending ? (await img.upload()).url : ''
      await api.admin.updateCategory(c.slug, { image })
      onSaved(image ? `The “${c.name}” tile photo is live.` : `The “${c.name}” tile now shows the neutral placeholder.`)
    } catch (e) { setError(e); setBusy(false) }
  }
  return <SidePanel title={`${c.name} tile photo`} subtitle="Home page “Shop by category” row and category menus" onClose={onClose}
    footer={<Footer busy={busy || img.preparing} dirty={!!img.pending || (cleared && !!c.image)} onCancel={onClose} onSave={save} />}>
    <div className="flex flex-col gap-3">
      <ImageDropzone label={`${c.name} tile photo`} previewSrc={preview} aspect={4 / 3} busy={img.preparing || busy}
        badge={img.pending ? 'Preview · not saved yet' : undefined}
        onPick={(f) => { setCleared(false); img.pick(f) }}
        onRemove={img.pending ? img.clear : preview ? () => setCleared(true) : undefined} removeLabel={img.pending ? 'Discard' : 'Remove'}
        hint={<>Shown at 4:3, at least 400 px wide. {HINT}</>} />
      {cleared && !img.pending && <p className="m-0 rounded-xl bg-canvas px-3.5 py-2.5 text-sm text-ink">Save to show the neutral placeholder instead of a photo.</p>}
      {(img.error || error) && <FormAlert error={img.error || error} />}
    </div>
  </SidePanel>
}

// ---------------- Listing photos ----------------
type Photo = { key: string; src: string; url?: string; prepared?: Awaited<ReturnType<typeof prepareImage>> }

export function ListingPhotosPanel({ product: p, onClose, onSaved }: { product: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const [photos, setPhotos] = useState<Photo[]>(() => (p.images || []).map((url: string) => ({ key: url, src: url, url })))
  const [busy, setBusy] = useState(false), [preparing, setPreparing] = useState(false), [error, setError] = useState<any>(null)
  const dirty = photos.length !== (p.images || []).length || photos.some((x, i) => x.url !== p.images[i])
  const add = async (file: File) => {
    setError(null); setPreparing(true)
    try { const prepared = await prepareImage(file, { minWidth: 500, maxWidth: 2000 }); setPhotos((list) => [...list, { key: prepared.previewUrl, src: prepared.previewUrl, prepared }].slice(0, 8)) }
    catch (e) { setError(e instanceof ImageCheckError ? { message: e.message } : e) } finally { setPreparing(false) }
  }
  const move = (i: number, to: number) => setPhotos((list) => { const next = [...list]; const [x] = next.splice(i, 1); next.splice(to, 0, x!); return next })
  const remove = (i: number) => {
    if (photos.length === 1) return setError({ message: 'A listing needs at least one photo. Add the new photo first, then remove this one.' })
    setPhotos((list) => { list[i]?.prepared?.release(); return list.filter((_, j) => j !== i) })
  }
  const save = async () => {
    setBusy(true); setError(null)
    try {
      const images: string[] = []
      for (const x of photos) images.push(x.url ?? (await uploadPrepared(x.prepared!)).url)
      await api.admin.saveProductImages(p.id, { images, updatedAt: p.updatedAt })
      photos.forEach((x) => x.prepared?.release())
      onSaved(`Photos for “${p.title}” were updated.`)
    } catch (e) { setError(e); setBusy(false) }
  }
  return <SidePanel title="Listing photos" subtitle={`${p.title} · ${p.shop?.name || ''}`} onClose={onClose}
    footer={<Footer busy={busy || preparing} dirty={dirty} onCancel={onClose} onSave={save} label="Save photos" />}>
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm text-muted">The first photo is the cover on product cards. Up to 8 photos. The seller sees the change in My Shop Dashboard; it is recorded in the audit log.</p>
      <ol className="m-0 grid list-none grid-cols-2 gap-3 p-0">
        {photos.map((x, i) => <li key={x.key} className="flex flex-col gap-1.5">
          <div className="relative aspect-square overflow-hidden rounded-xl bg-photo">
            <img src={x.src} alt={`Photo ${i + 1}`} className="size-full object-cover" />
            {i === 0 && <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-surface/95 px-2 py-0.5 text-[11px] font-bold text-ink"><Star size={11} aria-hidden="true" /> Cover</span>}
            {x.prepared && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-surface/95 px-2 py-0.5 text-[11px] font-bold text-ink">New · not saved</span>}
          </div>
          <div className="flex gap-1">
            <button type="button" className="vbx-btn-outline min-h-11 flex-1 px-0" aria-label={`Move photo ${i + 1} earlier`} disabled={i === 0 || busy} onClick={() => move(i, i - 1)}><ArrowLeft size={15} /></button>
            <button type="button" className="vbx-btn-outline min-h-11 flex-1 px-0" aria-label={`Move photo ${i + 1} later`} disabled={i === photos.length - 1 || busy} onClick={() => move(i, i + 1)}><ArrowRight size={15} /></button>
            <button type="button" className="vbx-btn-outline min-h-11 flex-1 px-0 text-danger hover:border-danger hover:text-danger" aria-label={`Remove photo ${i + 1}`} disabled={busy} onClick={() => remove(i)}><Trash2 size={15} /></button>
          </div>
        </li>)}
      </ol>
      {photos.length < 8 ? <ImageDropzone label="new listing photo" busy={preparing || busy} onPick={add} hint={<>Square photos work best, at least 500 px wide. {HINT}</>} />
        : <p className="m-0 flex items-center gap-2 text-sm text-muted"><ImagePlus size={16} aria-hidden="true" /> Remove a photo to add another.</p>}
      {error && <FormAlert error={error} />}
    </div>
  </SidePanel>
}

// ---------------- Shop logo and cover ----------------
export function ShopImagesPanel({ shop: s, onClose, onSaved }: { shop: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const logo = usePendingImage({ minWidth: 200, maxWidth: 800 }), cover = usePendingImage({ minWidth: 1200, maxWidth: 2400 })
  const [clear, setClear] = useState({ logo: false, cover: false })
  const [busy, setBusy] = useState(false), [error, setError] = useState<any>(null)
  const dirty = !!logo.pending || !!cover.pending || (clear.logo && !!s.logo) || (clear.cover && !!s.cover)
  const save = async () => {
    setBusy(true); setError(null)
    try {
      const body: Record<string, string> = {}
      if (logo.pending) body.logo = (await logo.upload()).url; else if (clear.logo) body.logo = ''
      if (cover.pending) body.cover = (await cover.upload()).url; else if (clear.cover) body.cover = ''
      await api.admin.saveShopImages(s.id, body)
      onSaved(`Images for ${s.name} were updated.`)
    } catch (e) { setError(e); setBusy(false) }
  }
  const field = (kind: 'logo' | 'cover', label: string, img: ReturnType<typeof usePendingImage>, aspect: number, hint: string) => {
    const preview = img.pending?.previewUrl ?? (clear[kind] ? null : s[kind] || null)
    return <section className="flex flex-col gap-2" aria-labelledby={'shop-img-' + kind}>
      <h3 id={'shop-img-' + kind} className="m-0 font-sans text-xs font-bold uppercase tracking-[.08em] text-muted">{label}</h3>
      <ImageDropzone label={`${s.name} ${label.toLowerCase()}`} previewSrc={preview} aspect={aspect} fit={kind === 'logo' ? 'contain' : 'cover'} busy={img.preparing || busy}
        badge={img.pending ? 'Preview · not saved yet' : undefined}
        onPick={(f) => { setClear((c) => ({ ...c, [kind]: false })); img.pick(f) }}
        onRemove={img.pending ? img.clear : preview ? () => setClear((c) => ({ ...c, [kind]: true })) : undefined} removeLabel={img.pending ? 'Discard' : 'Remove'}
        hint={<>{hint} {HINT}</>} />
      {img.error && <FormAlert error={img.error} />}
    </section>
  }
  return <SidePanel title="Shop logo and cover" subtitle={s.name} onClose={onClose}
    footer={<Footer busy={busy || logo.preparing || cover.preparing} dirty={dirty} onCancel={onClose} onSave={save} />}>
    <div className="flex flex-col gap-5">
      <p className="m-0 text-sm text-muted">Use this to fix an image that breaks marketplace rules or looks broken. Sellers normally manage these in Your Booth; the change is recorded in the audit log.</p>
      {field('cover', 'Cover photo', cover, 3, 'Shown wide (about 3:1 to 4:1), at least 1200 px wide.')}
      {field('logo', 'Logo', logo, 1, 'Square, at least 200 px. Without a logo the shop’s initial is shown.')}
      {error && <FormAlert error={error} />}
    </div>
  </SidePanel>
}

