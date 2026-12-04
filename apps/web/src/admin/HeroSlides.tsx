'use client'
// Marketplace Admin › Homepage hero (permission hero:manage). Staff add slides (photo, label, title, text, button), put
// them in order, and show or hide them; the homepage slider shows the shown ones in this order on the next page load.
// With no slide shown, the homepage keeps its single hero photo (Site images › Hero photo). Every change is in the audit
// log. Until the database update (draft migration 0017) is applied, the page explains that instead of the editor.
import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import { HERO_SLIDE_LIMITS as L, type HeroSlide } from '@voxbazaar/shared'
import { api } from '../api'
import { useResource, fieldErrors } from '../lib/useResource'
import { Async, FormAlert } from '../components/ui'
import { formatDate } from '../lib/format'
import { href } from '../lib/router'
import { PageHeader, Panel, StatusPill, inputClass } from '../seller/ui'
import { ConfirmDialog, RequirePermission, SidePanel, useAnnounce } from './ui'
import { ImageDropzone, usePendingImage } from './ImageDropzone'
import { HeroSlider, HeroSlideView } from '../components/HeroSlider'

type Data = { ready: boolean; slides: HeroSlide[]; limits: typeof L }

export function AdminHeroSlides() {
  return <RequirePermission perm="hero:manage" section="Homepage hero"><HeroPage /></RequirePermission>
}

function HeroPage() {
  const res = useResource<Data>(() => api.admin.heroSlides(), [])
  const [notice, announce] = useAnnounce()
  const [editing, setEditing] = useState<HeroSlide | 'new' | null>(null)
  const [removing, setRemoving] = useState<HeroSlide | null>(null)
  const [busy, setBusy] = useState(''), [error, setError] = useState<any>(null)
  const done = (msg: string) => { setEditing(null); setRemoving(null); announce(msg); res.reload() }
  const run = async (key: string, work: () => Promise<unknown>, msg: string) => {
    setBusy(key); setError(null)
    try { await work(); done(msg) } catch (e) { setError(e); res.reload() } finally { setBusy('') }
  }

  return <div className="flex flex-col gap-5">
    <PageHeader overline="Marketplace Admin" title="Homepage hero"
      description="The slides beside the headline on the homepage. Visitors swipe them on phones and use the arrows and dots on larger screens. Changes show on the next page load."
      actions={res.data?.ready ? <button type="button" className="vbx-btn" disabled={res.data.slides.length >= L.maxSlides} onClick={() => setEditing('new')}><Plus size={17} aria-hidden="true" /> Add slide</button> : undefined} />
    {notice}
    {error && <FormAlert error={error} />}
    <Async resource={res} skeleton="list">{(data) => !data.ready ? <NotReady /> : <>
      <Panel title="On the homepage now" action={<a className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-vb-link underline" href={href('/')} target="_blank" rel="noopener">View homepage <ExternalLink size={13} aria-hidden="true" /></a>}>
        {data.slides.some((s) => s.active)
          ? <div className="max-w-[640px]"><HeroSlider slides={data.slides.filter((s) => s.active)} sizes="640px" label="Homepage hero preview" /></div>
          : <p className="m-0 rounded-xl bg-canvas px-4 py-3 text-sm text-ink">No slide is shown, so the homepage uses its single hero photo (<a className="font-semibold text-vb-link underline" href={href('/admin/site-images')}>Site images › Hero photo</a>). Show a slide below to replace it.</p>}
      </Panel>
      <Panel title={`Slides · ${data.slides.filter((s) => s.active).length} of up to ${L.maxActive} shown`}>
        {!data.slides.length ? <div className="flex flex-col items-start gap-3 py-2">
          <p className="m-0 text-sm text-muted">No slides yet. Add one for a season, an event or a promotion; it starts hidden so you can check it first.</p>
          <button type="button" className="vbx-btn-outline" onClick={() => setEditing('new')}><Plus size={16} aria-hidden="true" /> Add the first slide</button>
        </div> : <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {data.slides.map((s, i) => {
            const ids = data.slides.map((x) => x.id)
            const move = (to: number) => { const next = [...ids]; next.splice(i, 1); next.splice(to, 0, s.id); run('order', () => api.admin.orderHeroSlides(next), `“${s.title}” moved ${to < i ? 'up' : 'down'}.`) }
            return <li key={s.id} className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-[160px_minmax(0,1fr)] sm:items-start">
              <div className="aspect-[2/1] overflow-hidden rounded-lg bg-photo"><img src={s.image.url} alt="" className="size-full object-cover" /></div>
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-muted">#{i + 1}</span>
                  <StatusPill status={s.active ? 'active' : 'draft'} label={s.active ? 'Shown' : 'Hidden'} />
                  <span className="text-xs text-muted">Updated {formatDate(s.updatedAt)}</span>
                </div>
                <div className="min-w-0">
                  {s.label && <span className="block text-[11px] font-bold uppercase tracking-[.1em] text-vb-link">{s.label}</span>}
                  <b className="block text-ink">{s.title}</b>
                  {s.body && <p className="m-0 mt-0.5 line-clamp-2 text-sm text-muted">{s.body}</p>}
                  {s.button && <small className="mt-0.5 block truncate text-xs text-muted">Button: {s.button.label} → {s.button.url}</small>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="vbx-btn-outline min-h-10 px-3" aria-label={`Move “${s.title}” up`} disabled={i === 0 || !!busy} onClick={() => move(i - 1)}><ArrowUp size={15} aria-hidden="true" /></button>
                  <button type="button" className="vbx-btn-outline min-h-10 px-3" aria-label={`Move “${s.title}” down`} disabled={i === data.slides.length - 1 || !!busy} onClick={() => move(i + 1)}><ArrowDown size={15} aria-hidden="true" /></button>
                  <button type="button" className="vbx-btn-outline min-h-10" disabled={!!busy} onClick={() => run('toggle:' + s.id, () => api.admin.updateHeroSlide(s.id, { active: !s.active, updatedAt: s.updatedAt }), s.active ? `“${s.title}” is hidden from the homepage.` : `“${s.title}” is now on the homepage.`)}>
                    {s.active ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}{busy === 'toggle:' + s.id ? 'Saving…' : s.active ? 'Hide' : 'Show'}<span className="sr-only"> “{s.title}”</span></button>
                  <button type="button" className="vbx-btn-outline min-h-10" disabled={!!busy} onClick={() => setEditing(s)}><Pencil size={15} aria-hidden="true" /> Edit<span className="sr-only"> “{s.title}”</span></button>
                  <button type="button" className="vbx-btn-outline min-h-10 text-danger hover:border-danger hover:text-danger" disabled={!!busy} onClick={() => setRemoving(s)}><Trash2 size={15} aria-hidden="true" /> Delete<span className="sr-only"> “{s.title}”</span></button>
                </div>
              </div>
            </li>
          })}
        </ol>}
        <p className="m-0 mt-3 text-xs text-muted">Up to {L.maxSlides} slides, {L.maxActive} shown at once. The slider moves every {L.intervalSeconds} seconds, except for visitors who turn on “reduce motion”; everyone can pause it.</p>
      </Panel>
    </>}</Async>
    {editing && <SlideEditor slide={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={done} />}
    {removing && <ConfirmDialog title={`Delete “${removing.title}”?`} onClose={() => setRemoving(null)}
      actions={<><button type="button" className="vbx-btn-outline min-h-12" onClick={() => setRemoving(null)} data-autofocus>Keep slide</button>
        <button type="button" className="vbx-btn border-danger bg-danger hover:border-danger hover:bg-[#951c2c]" disabled={!!busy}
          onClick={() => run('delete', () => api.admin.deleteHeroSlide(removing.id), `“${removing.title}” was deleted.`)}>{busy === 'delete' ? 'Deleting…' : 'Delete slide'}</button></>}>
      <p className="m-0">{removing.active ? 'It disappears from the homepage right away. ' : ''}This can’t be undone; to take it off the homepage for now, hide it instead. The photo file is kept.</p>
    </ConfirmDialog>}
  </div>
}

function NotReady() {
  return <Panel>
    <div className="flex flex-col items-start gap-2">
      <h2 className="m-0 font-sans text-[16px] font-semibold tracking-normal text-ink">Waiting for a database update</h2>
      <p className="m-0 max-w-[44rem] text-sm leading-relaxed text-muted">Homepage hero slides are stored in a new table (draft migration 0017). The database team applies it after review and the owner’s approval. Until then the homepage keeps its single hero photo, which you can still replace in <a className="font-semibold text-vb-link underline" href={href('/admin/site-images')}>Site images › Hero photo</a>.</p>
    </div>
  </Panel>
}

const Text = ({ id, label, hint, error, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode }) => <div>
  <label htmlFor={id} className="block text-sm font-semibold text-ink">{label}</label>
  <div className="mt-1.5">{children}</div>
  <small id={id + '-hint'} className={'mt-1 block text-xs ' + (error ? 'font-semibold text-danger' : 'text-muted')}>{error || hint}</small>
</div>

function SlideEditor({ slide, onClose, onSaved }: { slide: HeroSlide | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const img = usePendingImage({ minWidth: L.imageMinWidth, variantWidths: [...L.imageVariantWidths] })
  const [f, setF] = useState({ alt: slide?.image.alt ?? '', label: slide?.label ?? '', title: slide?.title ?? '', body: slide?.body ?? '',
    buttonLabel: slide?.button?.label ?? '', buttonUrl: slide?.button?.url ?? '', active: slide?.active ?? false })
  const [busy, setBusy] = useState(false), [error, setError] = useState<any>(null)
  const set = (k: keyof typeof f, v: any) => { setF((x) => ({ ...x, [k]: v })); setError(null) }
  const errs = fieldErrors(error)
  const preview = img.pending?.previewUrl ?? slide?.image.url ?? null
  const save = async () => {
    const missing = [!preview && { field: 'image', message: 'Add a photo' }, !f.alt.trim() && { field: 'alt', message: 'Describe the image for people using screen readers' },
      !f.title.trim() && { field: 'title', message: 'Enter a title' }].filter(Boolean)
    if (missing.length) {
      setError({ message: 'Fill in the highlighted fields.', details: missing })
      const first = { image: 'hs-photo', alt: 'hs-alt', title: 'hs-title' }[(missing[0] as any).field as 'image' | 'alt' | 'title']
      setTimeout(() => document.getElementById(first)?.focus(), 30)
      return
    }
    setBusy(true); setError(null)
    try {
      const button = f.buttonLabel.trim() || f.buttonUrl.trim() ? { label: f.buttonLabel, url: f.buttonUrl } : null
      const fields = { label: f.label, title: f.title, body: f.body, button, active: f.active }
      if (slide) {
        const image = img.pending ? { ...(await img.upload()), alt: f.alt } : undefined
        await api.admin.updateHeroSlide(slide.id, { ...fields, ...(image ? { image } : { alt: f.alt }), updatedAt: slide.updatedAt })
      } else {
        await api.admin.addHeroSlide({ ...fields, image: { ...(await img.upload()), alt: f.alt } })
      }
      img.clear()
      onSaved(slide ? `“${f.title.trim()}” was saved${f.active ? ' and is on the homepage' : ''}.` : `“${f.title.trim()}” was added${f.active ? ' to the homepage' : ' (hidden)'}.`)
    } catch (e) { setError(e); setBusy(false) }
  }
  const draft = { image: { url: preview || '', width: 1, height: 1, alt: f.alt, variants: [] }, label: f.label.trim(), title: f.title.trim() || 'Your title',
    body: f.body.trim(), button: f.buttonLabel.trim() && f.buttonUrl.trim() ? { label: f.buttonLabel.trim(), url: f.buttonUrl.trim() } : null }
  return <SidePanel title={slide ? 'Edit slide' : 'Add slide'} subtitle="Homepage hero" onClose={onClose}
    footer={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" className="vbx-btn-outline min-h-12" onClick={onClose} disabled={busy}>Cancel</button>
      <button type="button" className="vbx-btn" onClick={save} disabled={busy || img.preparing}>{busy ? 'Saving…' : slide ? 'Save slide' : 'Add slide'}</button>
    </div>}>
    <div className="flex flex-col gap-4">
      {error && <FormAlert error={error.details?.length ? { message: error.message || 'Check the highlighted fields.' } : error} />}
      <div>
        <span id="hs-photo" tabIndex={-1} className="block text-sm font-semibold text-ink outline-offset-2">Photo (required)</span>
        <ImageDropzone className="mt-1.5" label="hero slide photo" previewSrc={preview} aspect={L.imageAspect} busy={img.preparing || busy}
          badge={img.pending ? 'Preview · not saved yet' : undefined} onPick={img.pick} onRemove={img.pending ? img.clear : undefined} removeLabel="Discard"
          hint={<>Landscape 2:1, at least {L.imageMinWidth} px wide. It is cropped to 4:3 on phones and 5:4 on desktop, so keep the subject near the middle. Resized to several sizes automatically.</>} />
        {(img.error || errs.image) && <div className="mt-2"><FormAlert error={img.error || { message: errs.image }} /></div>}
      </div>
      <Text id="hs-alt" label="Image description (required)" error={errs.alt} hint="What the photo shows, for people using screen readers. Not shown on the page.">
        <input id="hs-alt" className={inputClass} value={f.alt} maxLength={L.alt} onChange={(e) => set('alt', e.target.value)} aria-invalid={!!errs.alt || undefined} aria-describedby="hs-alt-hint" placeholder="e.g. Wrapped handmade gifts on a wooden market table" />
      </Text>
      <Text id="hs-label" label="Small label (optional)" error={errs.label} hint={`Above the title, in capitals. Up to ${L.label} characters.`}>
        <input id="hs-label" className={inputClass} value={f.label} maxLength={L.label} onChange={(e) => set('label', e.target.value)} aria-describedby="hs-label-hint" placeholder="e.g. Holiday Market" />
      </Text>
      <Text id="hs-title" label="Title (required)" error={errs.title} hint={`Up to ${L.title} characters.`}>
        <input id="hs-title" className={inputClass} value={f.title} maxLength={L.title} onChange={(e) => set('title', e.target.value)} aria-invalid={!!errs.title || undefined} aria-describedby="hs-title-hint" placeholder="e.g. Gifts from local makers" />
      </Text>
      <Text id="hs-body" label="Text (optional)" error={errs.body} hint={`${f.body.length}/${L.body} characters.`}>
        <textarea id="hs-body" className={inputClass.replace('h-12', 'min-h-24 py-2.5')} value={f.body} maxLength={L.body} onChange={(e) => set('body', e.target.value)} aria-describedby="hs-body-hint" />
      </Text>
      <fieldset className="m-0 grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold text-ink">Button (optional)</legend>
        <Text id="hs-btn-label" label="Button text" error={errs.buttonLabel} hint={`Up to ${L.buttonLabel} characters.`}>
          <input id="hs-btn-label" className={inputClass} value={f.buttonLabel} maxLength={L.buttonLabel} onChange={(e) => set('buttonLabel', e.target.value)} aria-invalid={!!errs.buttonLabel || undefined} aria-describedby="hs-btn-label-hint" placeholder="e.g. Shop gifts" />
        </Text>
        <Text id="hs-btn-url" label="Button link" error={errs.buttonUrl} hint="A page here (/products?tags=gifts) or https://…">
          <input id="hs-btn-url" className={inputClass} value={f.buttonUrl} maxLength={L.buttonUrl} inputMode="url" onChange={(e) => set('buttonUrl', e.target.value)} aria-invalid={!!errs.buttonUrl || undefined} aria-describedby="hs-btn-url-hint" placeholder="/products?tags=gifts" />
        </Text>
      </fieldset>
      <label className="flex min-h-11 items-center gap-3 rounded-xl border border-line px-3 text-sm font-semibold text-ink">
        <input type="checkbox" className="size-5 accent-[var(--color-vb-blue)]" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> Show on the homepage
      </label>
      {preview && <section aria-labelledby="hs-preview">
        <h3 id="hs-preview" className="m-0 mb-2 font-sans text-xs font-bold uppercase tracking-[.08em] text-muted">Preview</h3>
        <HeroSlideView slide={draft} imageSrc={preview} sizes="440px" tabbable={false} />
      </section>}
    </div>
  </SidePanel>
}
