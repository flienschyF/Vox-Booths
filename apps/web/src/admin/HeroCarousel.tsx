'use client'
// Marketplace Admin › Content management › Homepage › Hero carousel (permission hero:manage).
// Admins manage the homepage slideshow: each slide has a photo, its own headline, description and optional button
// (label + link), an image description for screen readers, and a focal point (the part of the photo that must stay in
// view when phones, tablets and desktops crop it). Slides can be added, edited, replaced, hidden, reordered and deleted,
// checked in a desktop, tablet and phone preview, saved as a draft and published.
// Photos are optimized in the browser and uploaded with POST /api/media as soon as they are chosen; the slides only
// change on the server with "Save changes" (PUT /api/admin/hero-carousel/draft) and reach the homepage with "Publish
// changes" (POST /api/admin/hero-carousel/publish). The text is stored next to the photo, never drawn into it. No code,
// image paths or AI service are involved.
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, CheckCircle2, ChevronDown, ExternalLink, Eye, EyeOff, ImagePlus, Monitor, RefreshCw, RotateCcw, Smartphone, Tablet, Trash2, UploadCloud } from 'lucide-react'
import { HERO_CAROUSEL as C, HERO_CAROUSEL_DEFAULT, HERO_FOCAL_CENTER, heroObjectPosition, heroSlide, heroText, isHeroCtaUrl, shownHeroSlides, type HeroFocal, type HeroSlide } from '@voxbazaar/shared'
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

type State = { version: number; draft: HeroSlide[]; published: HeroSlide[]; draftSavedAt: string | null; publishedAt: string | null; unpublishedChanges: boolean }
type Item = { key: string; slide: HeroSlide | null; status: 'ready' | 'uploading'; note?: 'new' | 'replaced'; previewUrl?: string }
type Device = 'desktop' | 'tablet' | 'phone'
type Field = 'alt' | 'label' | 'url'

let seq = 0
const fromSlides = (list: HeroSlide[]): Item[] => list.map((slide) => ({ key: 's' + seq++, slide: { ...slide }, status: 'ready' }))
/** A slide as the form sees it: text trimmed, the button's two fields kept even while one is still empty. */
const formKey = (s: HeroSlide) => [s.url, heroText(s.alt), !!s.hidden, s.focal?.x ?? 50, s.focal?.y ?? 50, heroText(s.headline), heroText(s.description), heroText(s.cta?.label), (s.cta?.url ?? '').trim()]
const sameSlides = (a: HeroSlide[], b: HeroSlide[]) => JSON.stringify(a.map(formKey)) === JSON.stringify(b.map(formKey))
const when = (iso: string | null) => (iso ? `${formatDate(iso)}, ${new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : null)
const plural = (n: number) => `${n} ${n === 1 ? 'slide' : 'slides'}`
const pad = (n: number) => String(n).padStart(2, '0')
const fieldId = (key: string, field: Field) => `hc-${field}-${key}`
/** What the homepage shows for a list: its shown slides, or the built-in ones if none (the API does the same). */
const onHomepage = (list: HeroSlide[]) => { const shown = shownHeroSlides(list); return shown.length ? shown : HERO_CAROUSEL_DEFAULT }

/** What is wrong with a slide's button, if anything: both fields or neither, and a safe link. */
function ctaProblem(s: HeroSlide): { field: Field; message: string } | null {
  const label = heroText(s.cta?.label), url = (s.cta?.url ?? '').trim()
  if (!label && !url) return null
  if (!url) return { field: 'url', message: 'Add the page the button opens, or clear the button text.' }
  if (!label) return { field: 'label', message: 'Add the button text, or clear the link.' }
  if (!isHeroCtaUrl(url)) return { field: 'url', message: 'Use a VoxBooths page that starts with / (for example /makers), or a full address that starts with https://' }
  return null
}

// The widths the hero is drawn at on the homepage: beside the headline on a 1280 px screen, full width on a tablet,
// and full width on a phone (390 px screen).
const DEVICES: Record<Device, { label: string; width: number; icon: typeof Monitor; note: string }> = {
  desktop: { label: 'Desktop', width: 566, icon: Monitor, note: 'Desktop: beside the homepage headline, text on a panel over the photo.' },
  tablet: { label: 'Tablet', width: 720, icon: Tablet, note: 'Tablet: full width, text on a panel over the photo.' },
  phone: { label: 'Phone', width: 358, icon: Smartphone, note: 'Phone: text below the photo, so the photo stays large.' },
}
const CROPS = [{ name: 'Desktop', aspect: 'aspect-[5/4]' }, { name: 'Tablet', aspect: 'aspect-[16/9]' }, { name: 'Phone', aspect: 'aspect-[4/3]' }]

export function AdminHeroCarousel() {
  return <RequirePermission perm="hero:manage" section="Hero carousel"><Page /></RequirePermission>
}

function Page() {
  const res = useResource<State>(() => api.admin.heroCarousel(), [])
  // Lives here, not in the editor: the editor starts afresh after every save, and the message must stay.
  const [notice, announce] = useAnnounce()
  return <div className="flex flex-col gap-5">
    <PageHeader overline="Marketplace Admin · Content management › Homepage" title="Hero carousel"
      description="The slideshow beside the headline on the homepage. Each slide has its own photo, headline, description and optional button. Edit the slides, check them on desktop, tablet and phone, then publish: visitors see the changes on their next page load." />
    {notice}
    <Async resource={res} skeleton="list">{(state) => <Editor key={state.version} state={state} onChanged={res.reload} announce={announce} />}</Async>
  </div>
}

function Editor({ state, onChanged, announce }: { state: State; onChanged: () => void; announce: (msg: string) => void }) {
  const [items, setItems] = useState<Item[]>(() => fromSlides(state.draft))
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [device, setDevice] = useState<Device>('desktop')
  const [busy, setBusy] = useState<'' | 'save' | 'publish'>(''), [error, setError] = useState<any>(null)
  const [attempted, setAttempted] = useState(false) // show every field problem after the first Save or Publish
  const [removing, setRemoving] = useState<Item | null>(null)
  const addInput = useRef<HTMLInputElement>(null)
  const ready = items.filter((i) => i.slide).map((i) => i.slide!)
  const shownItems = items.filter((i) => i.slide && !i.slide.hidden)
  const hiddenCount = ready.length - shownItems.length
  const uploading = items.some((i) => i.status === 'uploading')
  const dirty = items.length !== state.draft.length || !sameSlides(ready, state.draft) || uploading
  const live = !dirty && !state.unpublishedChanges
  const preview = shownItems.map((i) => heroSlide(i.slide!))
  const selected = Math.max(0, shownItems.findIndex((i) => i.key === openKey))

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const patchSlide = (key: string, change: Partial<HeroSlide>) => setItems((list) => list.map((i) => (i.key === key && i.slide ? { ...i, slide: { ...i.slide, ...change } } : i)))
  const upload = async (file: File, key: string, note: 'new' | 'replaced') => {
    setError(null)
    try {
      const prepared = await prepareImage(file, { minWidth: C.imageMinWidth, maxWidth: C.imageMaxWidth, variantWidths: [...C.imageVariantWidths] })
      setItems((list) => list.map((i) => (i.key === key ? { ...i, previewUrl: prepared.previewUrl } : i)))
      const up = await uploadPrepared(prepared)
      setItems((list) => list.map((i) => {
        if (i.key !== key) return i
        // A replacement keeps the slide's place, text, button and hidden state. The new photo needs its own description,
        // and its focal point starts in the centre.
        const { focal: _f, ...kept } = i.slide ?? ({} as Partial<HeroSlide>)
        return { ...i, status: 'ready', note, slide: { ...kept, url: up.url, width: up.width, height: up.height, variants: up.variants, alt: '' } }
      }))
      setOpenKey(key)
      setTimeout(() => document.getElementById(fieldId(key, 'alt'))?.focus(), 60)
    } catch (e: any) {
      const message = e instanceof ImageCheckError ? e.message : e?.message || 'The upload failed. Try again.'
      // A failed new slide is removed; a failed replacement keeps the photo it was replacing.
      setItems((list) => list.flatMap((i) => i.key !== key ? [i] : note === 'new' ? [] : [{ ...i, status: 'ready' as const, previewUrl: undefined }]))
      setError({ message })
    }
  }
  const add = (files: FileList | File[] | null) => {
    const room = C.maxImages - items.length
    const list = [...(files || [])].slice(0, Math.max(0, room))
    if (!list.length && files && [...files].length) return setError({ message: `The carousel can have up to ${C.maxImages} slides. Delete one first.` })
    for (const file of list) { const key = 's' + seq++; setItems((l) => [...l, { key, slide: null, status: 'uploading' }]); upload(file, key, 'new') }
  }
  const replace = (item: Item, file: File) => { setItems((list) => list.map((i) => (i.key === item.key ? { ...i, status: 'uploading' } : i))); upload(file, item.key, 'replaced') }
  const move = (from: number, to: number) => setItems((list) => { const next = [...list]; const [x] = next.splice(from, 1); next.splice(to, 0, x!); return next })
  const toggleHidden = (item: Item) => {
    if (!item.slide) return
    const { hidden, ...rest } = item.slide
    setItems((list) => list.map((i) => (i.key === item.key ? { ...i, slide: hidden ? rest : { ...rest, hidden: true } } : i)))
  }
  const focusField = (key: string, field: Field) => { setOpenKey(key); setTimeout(() => document.getElementById(fieldId(key, field))?.focus(), 60) }

  const check = () => {
    if (uploading) return 'Wait until every image has finished uploading.'
    if (!ready.length) return 'The carousel needs at least one slide.'
    if (!shownItems.length) return 'Show at least one slide on the homepage. Hidden slides stay in the list for later.'
    for (const [n, item] of items.entries()) {
      const s = item.slide
      if (!s) continue
      if (!heroText(s.alt)) { focusField(item.key, 'alt'); return `Describe the image on slide ${n + 1} for people using screen readers.` }
      const problem = ctaProblem(s)
      if (problem) { focusField(item.key, problem.field); return `Slide ${n + 1}: ${problem.message}` }
    }
    return null
  }
  const save = async (thenPublish: boolean) => {
    setAttempted(true)
    const problem = check()
    if (problem) return setError({ message: problem })
    setBusy(thenPublish ? 'publish' : 'save'); setError(null)
    try {
      let version = state.version
      if (dirty) version = (await api.admin.saveHeroCarousel({ images: ready.map((s) => heroSlide(s)), version })).version
      if (thenPublish) await api.admin.publishHeroCarousel({ version })
      announce(thenPublish ? `Published. The homepage now shows ${plural(shownItems.length)}.` : 'Changes saved. They are not on the homepage until you publish them.')
      onChanged()
    } catch (e: any) {
      // Validation problems from the server: one line per problem, so nothing is hidden behind a summary.
      const details: { message: string }[] = Array.isArray(e?.details) ? e.details : []
      setError(details.length ? { message: details.map((d) => d.message).join(' ') } : e)
      setBusy('')
    }
  }

  const status = uploading ? { tone: 'pending', text: 'Uploading…' }
    : dirty ? { tone: 'pending', text: 'Unsaved changes' }
    : state.unpublishedChanges ? { tone: 'submitted', text: 'Saved, not published' }
    : { tone: 'active', text: 'Live and up to date' }
  const textButton = 'btn-reset inline-flex min-h-11 items-center text-sm font-semibold text-vb-link underline disabled:opacity-50'
  const published = onHomepage(state.published)

  return <>
    <Panel title="Live on the homepage now" action={<a className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-vb-link underline" href={href('/')} target="_blank" rel="noopener">View homepage <ExternalLink size={13} aria-hidden="true" /></a>}>
      <ol className="scroll-row m-0 flex list-none gap-3 p-0 pb-1">
        {published.map((s, i) => <li key={s.url + i} className="w-44 shrink-0">
          <div className="aspect-[16/9] overflow-hidden rounded-lg bg-photo"><img src={s.url} alt="" className="block size-full object-cover" style={{ objectPosition: heroObjectPosition(s) }} /></div>
          <p className="m-0 mt-1.5 text-xs font-semibold text-ink"><span className="tabular-nums text-muted">{pad(i + 1)}</span> {s.headline || <span className="font-normal text-muted">No headline</span>}</p>
        </li>)}
      </ol>
      <p className="m-0 mt-2 text-xs text-muted">{state.publishedAt ? `Published ${when(state.publishedAt)}.` : 'The built-in VoxBooths slides. Nothing has been published from here yet.'}</p>
    </Panel>

    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <Panel className="min-w-0" title={`Slides · ${items.length} of up to ${C.maxImages}${hiddenCount ? ` · ${hiddenCount} hidden` : ''}`} action={<button type="button" className="vbx-btn min-h-11" disabled={items.length >= C.maxImages || !!busy} onClick={() => addInput.current?.click()}><ImagePlus size={17} aria-hidden="true" /> Add slide</button>}>
        <input ref={addInput} type="file" accept={ACCEPT_ATTR} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {items.map((item, i) => <SlideRow key={item.key} item={item} n={i} count={items.length} place={shownItems.indexOf(item) + 1} shownCount={shownItems.length}
            open={openKey === item.key} busy={!!busy} attempted={attempted}
            onToggle={() => setOpenKey(openKey === item.key ? null : item.key)} onChange={(change) => patchSlide(item.key, change)} onReplace={(f) => replace(item, f)}
            onHide={() => toggleHidden(item)} onMove={(to) => move(i, to)} onDelete={() => setRemoving(item)} />)}
        </ol>
        {items.length < C.maxImages && <ImageDropzone className="mt-3" label="new slide image" onPick={(f) => add([f])} busy={!!busy}
          hint={<>Landscape photos work best (16:9), at least {C.imageMinWidth} px wide. JPG, PNG or WebP. Large photos are resized and converted to WebP automatically.</>} />}
      </Panel>

      <Panel className="min-w-0 xl:sticky xl:top-4" title="Preview" action={<div role="group" aria-label="Preview size" className="flex flex-wrap gap-1.5">
        {(Object.keys(DEVICES) as Device[]).map((d) => { const D = DEVICES[d], Icon = D.icon
          return <button key={d} type="button" className="vbx-chip min-h-10 px-3" aria-pressed={device === d} onClick={() => setDevice(d)}><Icon size={15} aria-hidden="true" />{D.label}</button> })}
      </div>}>
        {preview.length
          ? <div className="rounded-xl bg-canvas p-3 sm:p-4" onClickCapture={(e) => { if ((e.target as Element).closest('a')) e.preventDefault() }}>
            <ScaledFrame width={DEVICES[device].width}>
              <HeroCarousel slides={preview} layout={device} sizes={`${DEVICES[device].width}px`} label={`Preview of the hero carousel, ${DEVICES[device].label.toLowerCase()}`} activeIndex={selected} />
            </ScaledFrame>
          </div>
          : <p className="m-0 rounded-xl bg-canvas p-4 text-sm text-muted">No slide is shown. Show a slide or add one to see the preview.</p>}
        <p className="m-0 mt-2 text-xs leading-relaxed text-muted">{dirty ? 'Your changes, not saved yet.' : state.unpublishedChanges ? 'Your saved draft. Publish it to show it on the homepage.' : 'The same as the homepage.'} {DEVICES[device].note}{hiddenCount > 0 ? ` Hidden slides aren’t in the preview.` : ''}</p>
      </Panel>
    </div>

    {error && <FormAlert error={error} />}
    {/* Save bar: stays inside the page margins and keeps both buttons on one row on phones. */}
    <div className="sticky bottom-0 z-20 flex flex-col gap-2 rounded-xl border border-line bg-white/95 p-3 shadow-[0_-6px_18px_rgba(16,36,72,.08)] backdrop-blur sm:flex-row sm:items-center sm:justify-between md:px-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm" aria-live="polite">
        <StatusPill status={status.tone} label={status.text} />
        {live && <span className="hidden items-center gap-1 text-muted sm:inline-flex"><CheckCircle2 size={15} aria-hidden="true" className="text-success" /> The homepage shows these slides.</span>}
        {!dirty && state.unpublishedChanges && state.draftSavedAt && <span className="text-muted">Saved {when(state.draftSavedAt)}</span>}
        {dirty && <button type="button" className={textButton} disabled={!!busy || uploading} onClick={() => { setItems(fromSlides(state.draft)); setError(null); setAttempted(false) }}>Discard changes</button>}
        {!dirty && state.unpublishedChanges && <button type="button" className={textButton} disabled={!!busy} onClick={() => setItems(fromSlides(state.published))}>Go back to the live slides</button>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button type="button" className="vbx-btn-outline min-h-11 px-4" disabled={!dirty || !!busy || uploading} onClick={() => save(false)}>{busy === 'save' ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="vbx-btn min-h-11 px-4" disabled={live || !!busy || uploading} onClick={() => save(true)}>{busy === 'publish' ? 'Publishing…' : 'Publish changes'}</button>
      </div>
    </div>

    {removing && <ConfirmDialog title="Delete this slide from the carousel?" onClose={() => setRemoving(null)}
      actions={<><button type="button" className="vbx-btn-outline min-h-12" onClick={() => setRemoving(null)} data-autofocus>Keep slide</button>
        <button type="button" className="vbx-btn border-danger bg-danger hover:border-danger hover:bg-[#951c2c]" onClick={() => { setItems((l) => l.filter((i) => i.key !== removing.key)); if (openKey === removing.key) setOpenKey(null); setRemoving(null) }}>Delete slide</button></>}>
      <p className="m-0">{items.length === 1 ? 'This is the only slide. Add another before you save or publish.' : 'It leaves the carousel when you save or publish. Until then you can discard the change. To take it off the homepage for now, hide it instead.'} The image file itself is kept, so pages that still show it don’t break.</p>
    </ConfirmDialog>}
  </>
}

/** One slide in the list: a summary with its actions, and its editor when open. */
function SlideRow({ item, n, count, place, shownCount, open, busy, attempted, onToggle, onChange, onReplace, onHide, onMove, onDelete }: {
  item: Item; n: number; count: number; place: number; shownCount: number; open: boolean; busy: boolean; attempted: boolean
  onToggle: () => void; onChange: (c: Partial<HeroSlide>) => void; onReplace: (f: File) => void; onHide: () => void; onMove: (to: number) => void; onDelete: () => void
}) {
  const s = item.slide, hidden = !!s?.hidden, number = n + 1
  const editor = `hc-editor-${item.key}`
  const src = item.previewUrl || s?.url
  const missingAlt = !!s && !heroText(s.alt)
  return <li className={'@container min-w-0 rounded-xl border ' + (open ? 'border-vb-blue' : 'border-line')}>
    <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start">
      <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden rounded-lg bg-photo sm:w-44">
        {src && <img src={src} alt="" className={'block size-full object-cover ' + (hidden ? 'opacity-45 grayscale' : '')} style={{ objectPosition: s ? heroObjectPosition(s) : undefined }} />}
        {item.status === 'uploading' && <span role="status" className="absolute inset-0 grid place-items-center bg-white/75 text-sm font-bold text-ink"><span className="inline-flex items-center gap-2"><UploadCloud size={17} aria-hidden="true" /> Uploading…</span></span>}
        {s && <span className="absolute left-2 top-2 rounded-full bg-[#0B1730]/75 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">{hidden ? 'Hidden' : `${pad(place)} / ${pad(shownCount)}`}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-ink">Slide {number}</b>
          {item.note === 'new' && <StatusPill status="submitted" label="New" />}
          {item.note === 'replaced' && <StatusPill status="submitted" label="New image" />}
          {hidden && <StatusPill status="draft" label="Hidden from the homepage" />}
          {missingAlt && item.status === 'ready' && <StatusPill status="pending" label="Needs an image description" />}
        </div>
        {s && <p className="m-0 font-display text-[17px] font-semibold leading-snug text-ink">{heroText(s.headline) || <span className="font-sans text-sm font-normal text-muted">No headline</span>}</p>}
        {s?.cta && heroText(s.cta.label) && <p className="m-0 truncate text-xs text-muted">Button: <b className="font-semibold text-ink">{heroText(s.cta.label)}</b> → {s.cta.url}</p>}
        <div className="mt-1.5 flex flex-wrap gap-2">
          <button type="button" className="vbx-btn-outline min-h-10" aria-expanded={open} aria-controls={open ? editor : undefined} disabled={!s} onClick={onToggle}>
            {open ? 'Close' : 'Edit'}<span className="sr-only"> slide {number}</span><ChevronDown size={15} aria-hidden="true" className={open ? 'rotate-180' : ''} /></button>
          <button type="button" className="vbx-btn-outline min-h-10" disabled={!s || item.status !== 'ready' || busy} onClick={onHide}>
            {hidden ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}{hidden ? 'Show' : 'Hide'}<span className="sr-only"> slide {number}</span></button>
          <button type="button" className="vbx-btn-outline min-h-10 px-3" aria-label={`Move slide ${number} up`} disabled={n === 0 || busy} onClick={() => onMove(n - 1)}><ArrowUp size={15} aria-hidden="true" /></button>
          <button type="button" className="vbx-btn-outline min-h-10 px-3" aria-label={`Move slide ${number} down`} disabled={n === count - 1 || busy} onClick={() => onMove(n + 1)}><ArrowDown size={15} aria-hidden="true" /></button>
          <button type="button" className="vbx-btn-outline min-h-10 text-danger hover:border-danger hover:text-danger" disabled={busy || item.status === 'uploading'} onClick={onDelete}><Trash2 size={15} aria-hidden="true" /> Delete<span className="sr-only"> slide {number}</span></button>
        </div>
      </div>
    </div>
    {open && s && <SlideEditor id={editor} item={item} slide={s} number={number} busy={busy} attempted={attempted} onChange={onChange} onReplace={onReplace} />}
  </li>
}

/** The fields of one slide: photo and focal point on one side, text and button on the other. */
function SlideEditor({ id, item, slide, number, busy, attempted, onChange, onReplace }: {
  id: string; item: Item; slide: HeroSlide; number: number; busy: boolean; attempted: boolean; onChange: (c: Partial<HeroSlide>) => void; onReplace: (f: File) => void
}) {
  const [blurred, setBlurred] = useState<Record<string, boolean>>({})
  const focal = slide.focal ?? HERO_FOCAL_CENTER
  const src = item.previewUrl || slide.url
  const cta = { label: slide.cta?.label ?? '', url: slide.cta?.url ?? '' }
  const problem = ctaProblem(slide)
  const show = (field: Field) => attempted || blurred[field]
  const setCta = (change: Partial<typeof cta>) => onChange({ cta: { ...cta, ...change } })
  const altError = (attempted || blurred.alt) && !heroText(slide.alt) ? 'Describe the image: what does it show?' : undefined
  return <div id={id} role="group" aria-label={`Slide ${number} details`} className="grid gap-5 border-t border-line p-3 md:p-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="m-0 text-sm font-semibold text-ink">Photo and focal point</h3>
      <FocalPicker src={src} focal={focal} number={number} onChange={(f) => onChange({ focal: f })} />
      <ul aria-label="How each screen crops the photo" className="m-0 grid list-none grid-cols-3 items-end gap-2 p-0">
        {CROPS.map((c) => <li key={c.name}>
          <div className={'overflow-hidden rounded-md bg-photo ' + c.aspect}><img src={src} alt="" className="block size-full object-cover" style={{ objectPosition: heroObjectPosition({ focal }) }} /></div>
          <p className="m-0 mt-1 text-center text-[11px] font-semibold text-muted">{c.name}</p>
        </li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <label className={'vbx-btn-outline min-h-10 cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-vb-blue ' + (item.status !== 'ready' || busy ? 'pointer-events-none opacity-50' : '')}>
          <RefreshCw size={15} aria-hidden="true" /> Replace image<span className="sr-only"> on slide {number}</span>
          <input type="file" accept={ACCEPT_ATTR} className="sr-only" disabled={item.status !== 'ready' || busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onReplace(f) }} />
        </label>
        <button type="button" className="vbx-btn-outline min-h-10" disabled={focal.x === 50 && focal.y === 50} onClick={() => onChange({ focal: { ...HERO_FOCAL_CENTER } })}><RotateCcw size={15} aria-hidden="true" /> Centre the focal point</button>
      </div>
    </div>

    <div className="@container flex min-w-0 flex-col gap-4">
      <h3 className="m-0 text-sm font-semibold text-ink">Text on the slide</h3>
      <TextField id={`hc-headline-${item.key}`} label="Headline" max={C.headline} value={slide.headline ?? ''} onChange={(v) => onChange({ headline: v })}
        placeholder="Every maker has a story." hint="Optional. A short line in the large serif type." />
      <TextField id={`hc-description-${item.key}`} label="Description" max={C.description} multiline value={slide.description ?? ''} onChange={(v) => onChange({ description: v })}
        placeholder="One or two short sentences." hint="Optional. Short is best: one or two lines." />
      <fieldset className="m-0 grid min-w-0 gap-3 rounded-xl border border-line p-3 @md:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
        <legend className="px-1 text-sm font-semibold text-ink">Button (optional)</legend>
        <TextField id={fieldId(item.key, 'label')} label="Button text" max={C.ctaLabel} value={cta.label} onChange={(v) => setCta({ label: v })} onBlur={() => setBlurred((b) => ({ ...b, label: true }))}
          placeholder="Meet the Makers" error={problem?.field === 'label' && show('label') ? problem.message : undefined} />
        <TextField id={fieldId(item.key, 'url')} label="Opens" max={C.ctaUrl} value={cta.url} onChange={(v) => setCta({ url: v })} onBlur={() => setBlurred((b) => ({ ...b, url: true }))}
          placeholder="/makers or https://…" list="hc-pages" inputMode="url" counter={false}
          hint="A VoxBooths page (starts with /) or a full https:// address." error={problem?.field === 'url' && show('url') ? problem.message : undefined} />
        <datalist id="hc-pages">
          <option value="/makers">Meet the Makers</option><option value="/products">Shop All</option><option value="/sell">Open Your Shop</option>
          <option value="/local">Shop Local Makers</option><option value="/products?tags=personalized">Personalized Gifts</option>
        </datalist>
      </fieldset>
      <TextField id={fieldId(item.key, 'alt')} label="Image description (required)" max={C.alt} value={slide.alt} onChange={(v) => onChange({ alt: v })} onBlur={() => setBlurred((b) => ({ ...b, alt: true }))}
        placeholder="What the photo shows, e.g. Shoppers at a maker’s booth" hint="Read aloud by screen readers in place of the photo. Describe the photo, not the headline." error={altError} />
    </div>
  </div>
}

function TextField({ id, label, value, max, onChange, onBlur, multiline, placeholder, hint, error, list, inputMode, counter = true }: {
  id: string; label: string; value: string; max: number; onChange: (v: string) => void; onBlur?: () => void; multiline?: boolean
  placeholder?: string; hint?: ReactNode; error?: string; list?: string; inputMode?: 'url'; counter?: boolean
}) {
  const describedBy = [hint && id + '-hint', error && id + '-err'].filter(Boolean).join(' ') || undefined
  const props = { id, value, maxLength: max, placeholder, onBlur, 'aria-describedby': describedBy, 'aria-invalid': !!error || undefined }
  return <div className="flex min-w-0 flex-col gap-1.5">
    <div className="flex items-baseline justify-between gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-ink">{label}</label>
      {counter && <span aria-hidden="true" className="text-xs tabular-nums text-muted">{value.length}/{max}</span>}
    </div>
    {multiline
      ? <textarea {...props} rows={3} className={inputClass + ' h-auto min-h-[5.5rem] resize-y py-2.5 leading-relaxed'} onChange={(e) => onChange(e.target.value)} />
      : <input {...props} list={list} inputMode={inputMode} autoComplete="off" spellCheck={inputMode === 'url' ? false : undefined} className={inputClass} onChange={(e) => onChange(e.target.value)} />}
    {hint && <small id={id + '-hint'} className="text-xs leading-relaxed text-muted">{hint}</small>}
    {error && <small id={id + '-err'} role="alert" className="text-xs font-semibold text-danger">{error}</small>}
  </div>
}

/**
 * The photo at its own shape with a marker on the focal point: click or drag on it to move the point. The two sliders
 * do the same with the keyboard (and say the position in percent).
 */
function FocalPicker({ src, focal, number, onChange }: { src: string; focal: HeroFocal; number: number; onChange: (f: HeroFocal) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const place = (e: PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect()
    if (!r || !r.width || !r.height) return
    const pct = (v: number) => Math.round(Math.min(100, Math.max(0, v * 100)))
    onChange({ x: pct((e.clientX - r.left) / r.width), y: pct((e.clientY - r.top) / r.height) })
  }
  const slider = 'h-11 w-full cursor-pointer accent-vb-blue'
  return <div className="flex flex-col gap-2">
    <div className="flex justify-center rounded-lg bg-photo">
      <div ref={box} className="relative inline-block max-w-full cursor-crosshair touch-none select-none"
        onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); place(e) }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) place(e) }}>
        <img src={src} alt="" draggable={false} className="block max-h-72 w-auto max-w-full rounded-lg" />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-white/80 shadow-[0_0_0_.5px_rgba(11,23,48,.4)]" style={{ left: `${focal.x}%` }} />
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-px bg-white/80 shadow-[0_0_0_.5px_rgba(11,23,48,.4)]" style={{ top: `${focal.y}%` }} />
        <span aria-hidden="true" className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-vb-blue/35 shadow-[0_0_0_1.5px_rgba(11,23,48,.6),0_4px_12px_rgba(11,23,48,.35)]" style={{ left: `${focal.x}%`, top: `${focal.y}%` }} />
      </div>
    </div>
    <p className="m-0 text-xs leading-relaxed text-muted">Click or drag on the photo to mark the part that must stay in view. Each screen crops the photo to a different shape:</p>
    <div className="grid gap-x-4 sm:grid-cols-2">
      <label className="flex flex-col text-xs font-semibold text-ink">
        <span className="flex justify-between">Left to right<span className="tabular-nums text-muted">{focal.x}%</span></span>
        <input type="range" min={0} max={100} step={1} value={focal.x} className={slider} aria-label={`Focal point on slide ${number}, left to right`} onChange={(e) => onChange({ ...focal, x: Number(e.target.value) })} />
      </label>
      <label className="flex flex-col text-xs font-semibold text-ink">
        <span className="flex justify-between">Top to bottom<span className="tabular-nums text-muted">{focal.y}%</span></span>
        <input type="range" min={0} max={100} step={1} value={focal.y} className={slider} aria-label={`Focal point on slide ${number}, top to bottom`} onChange={(e) => onChange({ ...focal, y: Number(e.target.value) })} />
      </label>
    </div>
  </div>
}

/**
 * Shows its content at a fixed width (the device being previewed), scaled down to fit when the column is narrower, so
 * the preview keeps the real layout and proportions instead of reflowing.
 */
function ScaledFrame({ width, children }: { width: number; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ scale: 1, height: 0 })
  useEffect(() => {
    const o = outer.current, i = inner.current
    if (!o || !i) return
    const update = () => { const scale = Math.min(1, o.clientWidth / width); setFit({ scale, height: Math.ceil(i.offsetHeight * scale) }) }
    const ro = new ResizeObserver(update)
    ro.observe(o); ro.observe(i); update()
    return () => ro.disconnect()
  }, [width])
  return <div ref={outer} className="w-full overflow-hidden" style={{ height: fit.height || undefined }}>
    <div ref={inner} className="mx-auto origin-top-left" style={{ width, transform: fit.scale < 1 ? `scale(${fit.scale})` : undefined, marginInline: fit.scale < 1 ? 0 : undefined }}>{children}</div>
  </div>
}
