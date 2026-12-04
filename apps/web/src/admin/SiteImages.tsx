'use client'
// Marketplace Admin › Site images. One card per fixed image on the public website (home hero, banners, tiles; the
// list lives in packages/shared/src/site-images.ts). Choose → preview → Publish: the file is optimized in the browser,
// uploaded with POST /api/media and saved with PUT /api/admin/site-images/:key. The website reads it from GET /api/home
// on the next page load; no rebuild or code change. "Use default" (DELETE) brings back the built-in image.
// Category, listing and shop images are managed where those are: Categories, Listings, Sellers & verification.
import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { api } from '../api'
import { useResource, fieldErrors } from '../lib/useResource'
import { Async, FormAlert } from '../components/ui'
import { formatDate } from '../lib/format'
import { href } from '../lib/router'
import { PageHeader, Panel, StatusPill, inputClass } from '../seller/ui'
import { ConfirmDialog, RequirePermission, useAnnounce } from './ui'
import { ImageDropzone, usePendingImage } from './ImageDropzone'

export function AdminSiteImages() {
  return <RequirePermission perm="settings:manage" section="Site images"><SiteImagesPage /></RequirePermission>
}

function SiteImagesPage() {
  const res = useResource<any[]>(() => api.admin.siteImages(), [])
  const [notice, announce] = useAnnounce()
  return <div className="flex flex-col gap-5">
    <PageHeader overline="Marketplace Admin" title="Site images"
      description="Replace the photos on the public website. Choose an image, check the preview, then publish: the website shows it on the next page load. Category, listing and shop photos are changed in Categories, Listings and Sellers & verification." />
    {notice}
    <Async resource={res} skeleton="list">{(slots) => {
      const sections = [...new Set(slots.map((s) => s.section))]
      return <>{sections.map((section) => <section key={section} aria-labelledby={'si-' + section} className="flex flex-col gap-3">
        <h2 id={'si-' + section} className="m-0 font-sans text-xs font-bold uppercase tracking-[.08em] text-muted">{section}</h2>
        <div className="grid gap-4 xl:grid-cols-2">
          {slots.filter((s) => s.section === section).map((s) => <SlotCard key={s.key} slot={s} onSaved={(msg) => { announce(msg); res.reload() }} />)}
        </div>
      </section>)}
        <Panel title="Other images on the website">
          <ul className="m-0 grid list-none gap-2 p-0 text-sm sm:grid-cols-3">
            {[['Category tiles', '/admin/categories'], ['Listing photos', '/admin/products'], ['Shop logos and covers', '/admin/sellers']].map(([label, url]) =>
              <li key={url}><a className="flex min-h-11 items-center rounded-xl border border-line px-3.5 font-semibold text-vb-link no-underline hover:border-vb-blue" href={href(url)}>{label}</a></li>)}
          </ul>
        </Panel>
      </>
    }}</Async>
  </div>
}

function SlotCard({ slot, onSaved }: { slot: any; onSaved: (msg: string) => void }) {
  const current = slot.image
  const img = usePendingImage({ minWidth: slot.minWidth, variantWidths: slot.variantWidths })
  const [alt, setAlt] = useState<string>(current?.alt ?? slot.fallback.alt ?? '')
  const [busy, setBusy] = useState(false), [error, setError] = useState<any>(null), [confirmReset, setConfirmReset] = useState(false)
  const needsAlt = !!slot.fallback.alt
  const altChanged = !!current && alt.trim() !== (current.alt || '')
  const dirty = !!img.pending || altChanged
  const preview = img.pending?.previewUrl ?? current?.url ?? slot.fallback.src
  const errs = fieldErrors(error)

  const publish = async () => {
    if (needsAlt && !alt.trim()) return setError({ message: 'Describe the image before publishing.', details: [{ field: 'alt', message: 'Describe the image for people using screen readers' }] })
    setBusy(true); setError(null)
    try {
      const uploaded = img.pending ? await img.upload() : { url: current.url, width: current.width, height: current.height, variants: current.variants || [] }
      await api.admin.saveSiteImage(slot.key, { ...uploaded, alt: alt.trim() })
      img.clear()
      onSaved(`${slot.label} is now live on the website.`)
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  const reset = async () => {
    setBusy(true); setError(null)
    try { await api.admin.resetSiteImage(slot.key); setConfirmReset(false); setAlt(slot.fallback.alt || ''); onSaved(`${slot.label} is back to the default image.`) }
    catch (e) { setError(e); setConfirmReset(false) } finally { setBusy(false) }
  }
  const cancel = () => { img.clear(); setAlt(current?.alt ?? slot.fallback.alt ?? ''); setError(null) }

  return <Panel className="flex flex-col gap-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="m-0 font-sans text-[16px] font-semibold tracking-normal text-ink">{slot.label}</h3>
        <p className="m-0 mt-1 text-sm leading-relaxed text-muted">{slot.description}</p>
        {slot.key === 'home.hero' && <p className="m-0 mt-1 text-sm text-ink">When <a className="font-semibold text-vb-link underline" href={href('/admin/hero')}>Homepage hero</a> has slides shown, they take this photo’s place.</p>}
      </div>
      <StatusPill status={current ? 'active' : 'draft'} label={current ? `Custom · ${formatDate(current.updatedAt)}` : 'Default image'} />
    </div>
    <ImageDropzone label={slot.label} previewSrc={preview} aspect={slot.aspect} busy={img.preparing || busy}
      badge={img.pending ? 'Preview · not published yet' : !current && preview ? 'Default' : undefined}
      onPick={img.pick} onRemove={img.pending ? img.clear : current ? () => setConfirmReset(true) : undefined}
      removeLabel={img.pending ? 'Discard' : 'Use default'}
      hint={<>Best at {slot.aspectLabel}, at least {slot.minWidth} px wide. JPG, PNG or WebP. Large photos are resized and optimized before upload.</>} />
    {img.error && <FormAlert error={img.error} />}
    <div>
      <label htmlFor={'alt-' + slot.key} className="block text-sm font-semibold text-ink">Image description{needsAlt ? ' (required)' : ' (optional)'}</label>
      <input id={'alt-' + slot.key} className={inputClass + ' mt-1.5'} value={alt} maxLength={200} disabled={!current && !img.pending}
        onChange={(e) => { setAlt(e.target.value); setError(null) }} aria-invalid={!!errs.alt || undefined}
        aria-describedby={'alt-hint-' + slot.key} placeholder={needsAlt ? 'What the photo shows, e.g. “Potter shaping a bowl in her studio”' : 'Leave empty if the photo is decorative'} />
      <small id={'alt-hint-' + slot.key} className={'mt-1 block text-xs ' + (errs.alt ? 'font-semibold text-danger' : 'text-muted')}>{errs.alt || 'Read aloud by screen readers. Not shown on the page.'}</small>
    </div>
    {error && !errs.alt && <FormAlert error={error} />}
    <div className="flex flex-col-reverse gap-2 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between">
      <a className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-vb-link underline" href={href('/')} target="_blank" rel="noopener">View on website <ExternalLink size={13} aria-hidden="true" /></a>
      {dirty && <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <button type="button" className="vbx-btn-outline min-h-12" onClick={cancel} disabled={busy}>Cancel</button>
        <button type="button" className="vbx-btn" onClick={publish} disabled={busy || img.preparing}>{busy ? 'Publishing…' : img.pending ? 'Publish image' : 'Save description'}</button>
      </div>}
    </div>
    {confirmReset && <ConfirmDialog title={`Use the default ${slot.label.toLowerCase()}?`} onClose={() => setConfirmReset(false)}
      actions={<><button type="button" className="vbx-btn-outline min-h-12" onClick={() => setConfirmReset(false)} data-autofocus>Keep current image</button>
        <button type="button" className="vbx-btn" onClick={reset} disabled={busy}>{busy ? 'Saving…' : 'Use default'}</button></>}>
      <p className="m-0">The website goes back to the built-in image right away. The uploaded file is kept, so pages and orders that still show it don’t break.</p>
    </ConfirmDialog>}
  </Panel>
}
