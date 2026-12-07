'use client'
// Marketplace Admin › Content management › Homepage › Hero carousel (permission hero:manage). Admins add, replace,
// delete and reorder the homepage hero photos, preview the result, save a draft and publish it. Photos are optimized in
// the browser and uploaded with POST /api/media as soon as they are chosen; the list itself only changes on the server
// with "Save changes" (PUT /api/admin/hero-carousel/draft) and reaches the homepage with "Publish changes"
// (POST /api/admin/hero-carousel/publish). No code, image paths or AI service are involved.
import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, CheckCircle2, ExternalLink, ImagePlus, RefreshCw, Trash2, UploadCloud } from 'lucide-react'
import { HERO_CAROUSEL as C, type HeroImage } from '@voxbazaar/shared'
import { api } from '../api'
import { useResource } from '../lib/useResource'
import { Async, FormAlert } from '../components/ui'
import { formatDate } from '../lib/format'
import { href } from '../lib/router'
import { ACCEPT_ATTR, ImageCheckError, prepareImage, uploadPrepared } from '../lib/imageUpload'
import { PageHeader, Panel, StatusPill, inputClass } from '../seller/ui'
import { ConfirmDialog, RequirePermission, useAnnounce } from './ui'
import { ImageDropzone } from './ImageDropzone'
import { HeroCarousel } from '../components/HeroCarousel'

type State = { version: number; draft: HeroImage[]; published: HeroImage[]; draftSavedAt: string | null; publishedAt: string | null; unpublishedChanges: boolean }
type Item = { key: string; image: HeroImage | null; status: 'ready' | 'uploading' | 'error'; note?: 'new' | 'replaced'; previewUrl?: string; error?: string }

let seq = 0
const fromImages = (list: HeroImage[]): Item[] => list.map((image) => ({ key: 'i' + seq++, image, status: 'ready' }))
const sameList = (a: HeroImage[], b: HeroImage[]) => JSON.stringify(a.map((i) => [i.url, i.alt.trim()])) === JSON.stringify(b.map((i) => [i.url, i.alt.trim()]))
const when = (iso: string | null) => (iso ? `${formatDate(iso)}, ${new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : null)

export function AdminHeroCarousel() {
  return <RequirePermission perm="hero:manage" section="Hero carousel"><Page /></RequirePermission>
}

function Page() {
  const res = useResource<State>(() => api.admin.heroCarousel(), [])
  // Lives here, not in the editor: the editor starts afresh after every save, and the message must stay.
  const [notice, announce] = useAnnounce()
  return <div className="flex flex-col gap-5">
    <PageHeader overline="Marketplace Admin · Content management › Homepage" title="Hero carousel"
      description="The photos in the large frame beside the headline on the homepage. Visitors swipe them on phones and use the arrows on larger screens. Add, replace, delete or reorder photos, then publish: the homepage shows them on the next page load." />
    {notice}
    <Async resource={res} skeleton="list">{(state) => <Editor key={state.version} state={state} onChanged={res.reload} announce={announce} />}</Async>
  </div>
}

function Editor({ state, onChanged, announce }: { state: State; onChanged: () => void; announce: (msg: string) => void }) {
  const [items, setItems] = useState<Item[]>(() => fromImages(state.draft))
  const [busy, setBusy] = useState<'' | 'save' | 'publish'>(''), [error, setError] = useState<any>(null)
  const [removing, setRemoving] = useState<Item | null>(null)
  const addInput = useRef<HTMLInputElement>(null)
  const ready = items.filter((i) => i.image).map((i) => i.image!)
  const uploading = items.some((i) => i.status === 'uploading')
  const dirty = items.length !== state.draft.length || !sameList(ready, state.draft) || items.some((i) => i.status !== 'ready')
  const live = !dirty && !state.unpublishedChanges

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const patch = (key: string, change: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...change } : i)))
  const upload = async (file: File, key: string, note: 'new' | 'replaced', alt = '') => {
    setError(null)
    try {
      const prepared = await prepareImage(file, { minWidth: C.imageMinWidth, maxWidth: C.imageMaxWidth, variantWidths: [...C.imageVariantWidths] })
      patch(key, { previewUrl: prepared.previewUrl })
      const up = await uploadPrepared(prepared)
      patch(key, { status: 'ready', note, error: undefined, image: { url: up.url, width: up.width, height: up.height, variants: up.variants, alt } })
    } catch (e: any) {
      const message = e instanceof ImageCheckError ? e.message : e?.message || 'The upload failed. Try again.'
      // A failed new photo is removed; a failed replacement keeps the photo it was replacing.
      setItems((list) => list.flatMap((i) => i.key !== key ? [i] : note === 'new' ? [] : [{ ...i, status: 'ready' as const, previewUrl: undefined }]))
      setError({ message })
    }
  }
  const add = (files: FileList | File[] | null) => {
    const room = C.maxImages - items.length
    const list = [...(files || [])].slice(0, Math.max(0, room))
    if (!list.length && files && [...files].length) return setError({ message: `The carousel can have up to ${C.maxImages} photos. Delete one first.` })
    for (const file of list) { const key = 'i' + seq++; setItems((l) => [...l, { key, image: null, status: 'uploading' }]); upload(file, key, 'new') }
  }
  const replace = (item: Item, file: File) => { patch(item.key, { status: 'uploading' }); upload(file, item.key, 'replaced') }
  const move = (from: number, to: number) => setItems((list) => { const next = [...list]; const [x] = next.splice(from, 1); next.splice(to, 0, x!); return next })

  const check = () => {
    if (uploading) return 'Wait until every photo has finished uploading.'
    if (!ready.length) return 'The carousel needs at least one photo.'
    const n = items.findIndex((i) => i.image && !i.image.alt.trim())
    if (n >= 0) { setTimeout(() => document.getElementById('hc-alt-' + items[n]!.key)?.focus(), 30); return `Describe photo ${n + 1} for people using screen readers.` }
    return null
  }
  const save = async (thenPublish: boolean) => {
    const problem = check()
    if (problem) return setError({ message: problem })
    setBusy(thenPublish ? 'publish' : 'save'); setError(null)
    try {
      let version = state.version
      if (dirty) version = (await api.admin.saveHeroCarousel({ images: ready, version })).version
      if (thenPublish) await api.admin.publishHeroCarousel({ version })
      announce(thenPublish ? `Published. The homepage now shows ${ready.length} ${ready.length === 1 ? 'photo' : 'photos'}.` : 'Changes saved. They are not on the homepage until you publish them.')
      onChanged()
    } catch (e) { setError(e); setBusy('') }
  }

  const status = uploading ? { tone: 'pending', text: 'Uploading…' }
    : dirty ? { tone: 'pending', text: 'Unsaved changes' }
    : state.unpublishedChanges ? { tone: 'submitted', text: 'Saved, not published' }
    : { tone: 'active', text: 'Live and up to date' }

  return <>
    <Panel title="Live on the homepage now" action={<a className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-vb-link underline" href={href('/')} target="_blank" rel="noopener">View homepage <ExternalLink size={13} aria-hidden="true" /></a>}>
      <div className="max-w-[560px]"><HeroCarousel images={state.published} sizes="560px" label="Live hero carousel" /></div>
      <p className="m-0 mt-2 text-xs text-muted">{state.publishedAt ? `Published ${when(state.publishedAt)}.` : 'The built-in VoxBooths photos. Nothing has been published from here yet.'}</p>
    </Panel>

    <Panel title={`Your photos · ${items.length} of up to ${C.maxImages}`} action={<button type="button" className="vbx-btn min-h-11" disabled={items.length >= C.maxImages || !!busy} onClick={() => addInput.current?.click()}><ImagePlus size={17} aria-hidden="true" /> Add image</button>}>
      <input ref={addInput} type="file" accept={ACCEPT_ATTR} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((item, i) => <li key={item.key} className="grid gap-3 rounded-xl border border-line p-3 md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="relative aspect-[16/9] overflow-hidden rounded-lg bg-photo">
            {(item.previewUrl || item.image) && <img src={item.previewUrl || item.image!.url} alt="" className="size-full object-cover" />}
            {item.status === 'uploading' && <span role="status" className="absolute inset-0 grid place-items-center bg-white/75 text-sm font-bold text-ink"><span className="inline-flex items-center gap-2"><UploadCloud size={17} aria-hidden="true" /> Uploading…</span></span>}
            <span className="absolute left-2 top-2 rounded-full bg-[#0B1730]/75 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">{i + 1}/{items.length}</span>
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-ink">Photo {i + 1}</b>
              {item.note === 'new' && <StatusPill status="submitted" label="New" />}
              {item.note === 'replaced' && <StatusPill status="submitted" label="Replaced" />}
            </div>
            <div>
              <label htmlFor={'hc-alt-' + item.key} className="block text-sm font-semibold text-ink">Image description (required)</label>
              <input id={'hc-alt-' + item.key} className={inputClass + ' mt-1'} maxLength={C.alt} value={item.image?.alt ?? ''} disabled={!item.image}
                onChange={(e) => item.image && patch(item.key, { image: { ...item.image, alt: e.target.value } })}
                aria-invalid={!!item.image && !item.image.alt.trim() || undefined} placeholder="What the photo shows, e.g. Shoppers at a maker’s booth" />
            </div>
            <div className="flex flex-wrap gap-2">
              <label className={'vbx-btn-outline min-h-10 cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-vb-blue ' + (item.status !== 'ready' || busy ? 'pointer-events-none opacity-50' : '')}>
                <RefreshCw size={15} aria-hidden="true" /> Replace<span className="sr-only"> photo {i + 1}</span>
                <input type="file" accept={ACCEPT_ATTR} className="sr-only" disabled={item.status !== 'ready' || !!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) replace(item, f) }} />
              </label>
              <button type="button" className="vbx-btn-outline min-h-10 px-3" aria-label={`Move photo ${i + 1} up`} disabled={i === 0 || !!busy} onClick={() => move(i, i - 1)}><ArrowUp size={15} aria-hidden="true" /></button>
              <button type="button" className="vbx-btn-outline min-h-10 px-3" aria-label={`Move photo ${i + 1} down`} disabled={i === items.length - 1 || !!busy} onClick={() => move(i, i + 1)}><ArrowDown size={15} aria-hidden="true" /></button>
              <button type="button" className="vbx-btn-outline min-h-10 text-danger hover:border-danger hover:text-danger" disabled={!!busy || item.status === 'uploading'} onClick={() => setRemoving(item)}><Trash2 size={15} aria-hidden="true" /> Delete<span className="sr-only"> photo {i + 1}</span></button>
            </div>
          </div>
        </li>)}
      </ol>
      {items.length < C.maxImages && <ImageDropzone className="mt-3" label="new hero photo" onPick={(f) => add([f])} busy={!!busy}
        hint={<>Landscape photos work best (16:9), at least {C.imageMinWidth} px wide. JPG, PNG or WebP. Large photos are resized and optimized automatically.</>} />}
    </Panel>

    {ready.length > 0 && dirty && <Panel title="Preview of your changes">
      <div className="max-w-[560px]"><HeroCarousel images={ready} sizes="560px" label="Preview of the hero carousel" /></div>
    </Panel>}

    {error && <FormAlert error={error} />}
    <div className="sticky bottom-0 z-20 -mx-4 flex flex-col gap-3 border-t border-line bg-white/95 px-4 py-3 backdrop-blur md:mx-0 md:rounded-xl md:border sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
        <StatusPill status={status.tone} label={status.text} />
        {live && <span className="inline-flex items-center gap-1 text-muted"><CheckCircle2 size={15} aria-hidden="true" className="text-success" /> The homepage shows these photos.</span>}
        {!dirty && state.unpublishedChanges && state.draftSavedAt && <span className="text-muted">Saved {when(state.draftSavedAt)}</span>}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        {dirty && <button type="button" className="vbx-btn-outline min-h-12" disabled={!!busy || uploading} onClick={() => { setItems(fromImages(state.draft)); setError(null) }}>Discard changes</button>}
        {!dirty && state.unpublishedChanges && <button type="button" className="vbx-btn-outline min-h-12" disabled={!!busy} onClick={() => setItems(fromImages(state.published))}>Go back to the live photos</button>}
        <button type="button" className="vbx-btn-outline min-h-12" disabled={!dirty || !!busy || uploading} onClick={() => save(false)}>{busy === 'save' ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="vbx-btn" disabled={live || !!busy || uploading} onClick={() => save(true)}>{busy === 'publish' ? 'Publishing…' : 'Publish changes'}</button>
      </div>
    </div>

    {removing && <ConfirmDialog title="Delete this photo from the carousel?" onClose={() => setRemoving(null)}
      actions={<><button type="button" className="vbx-btn-outline min-h-12" onClick={() => setRemoving(null)} data-autofocus>Keep photo</button>
        <button type="button" className="vbx-btn border-danger bg-danger hover:border-danger hover:bg-[#951c2c]" onClick={() => { setItems((l) => l.filter((i) => i.key !== removing.key)); setRemoving(null) }}>Delete photo</button></>}>
      <p className="m-0">{items.length === 1 ? 'This is the only photo. Add another before you save or publish.' : 'It leaves the carousel when you save or publish. Until then you can discard the change.'} The file itself is kept, so pages that still show it don’t break.</p>
    </ConfirmDialog>}
  </>
}
