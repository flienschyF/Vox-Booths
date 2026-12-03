'use client'
// Marketplace Admin › Home page (settings:manage). Edits settings.homeHero and settings.homeTiles through
// GET/PUT /api/admin/settings. Photos are uploaded first (POST /api/media) and shown here as a preview; the home page
// changes when "Save and publish" is pressed. Empty fields fall back to the built-in hero (lib/homeDefaults).
import { useState, type FormEvent } from 'react'
import { ExternalLink, RotateCcw } from 'lucide-react'
import { api } from '../api'
import { useResource, fieldErrors } from '../lib/useResource'
import { Async, FormAlert } from '../components/ui'
import { Media } from '../components/Cards'
import { href } from '../lib/router'
import { DEFAULT_HERO, EMPTY_HERO, EMPTY_TILES, type HomeHero, type HomeTiles } from '../lib/homeDefaults'
import { Field, PageHeader, Panel, inputClass } from '../seller/ui'
import { RequirePermission, useAnnounce } from './ui'
import { ImageUploadBox } from './ImageUploadBox'

export function AdminHomeContent() {
  return <RequirePermission perm="settings:manage" section="Home page"><HomeContentPage /></RequirePermission>
}

function HomeContentPage() {
  const res = useResource<any>(() => api.admin.settings(), [])
  const [notice, announce] = useAnnounce()
  return <div className="flex flex-col gap-5">
    <PageHeader overline="Marketplace Admin" title="Home page" description="The hero at the top of the home page and the Personalized Gifts tile. Upload, preview, then publish: buyers see the change right away." />
    {notice}
    <Async resource={res} skeleton="list">{(st) => <HomeForm key={JSON.stringify([st.homeHero, st.homeTiles])} hero={{ ...EMPTY_HERO, ...st.homeHero }} tiles={{ ...EMPTY_TILES, ...st.homeTiles }}
      onSaved={(next) => { res.setData(next); announce('Published. The home page shows the new hero now.') }} />}</Async>
  </div>
}

const DefaultPhoto = ({ label }: { label: string }) => <span className="relative block size-full">
  <Media src={DEFAULT_HERO.image} alt="" eager className="size-full opacity-80 [&_img]:[object-position:85%_50%]" />
  <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-muted shadow-sm">{label}</span>
</span>

function HomeForm({ hero, tiles, onSaved }: { hero: HomeHero; tiles: HomeTiles; onSaved: (s: any) => void }) {
  const [h, setH] = useState<HomeHero>(hero)
  const [t, setT] = useState<HomeTiles>(tiles)
  const [busy, setBusy] = useState(false), [error, setError] = useState<any>(null)
  const errs = fieldErrors(error)
  const set = (patch: Partial<HomeHero>) => setH((x) => ({ ...x, ...patch }))
  const fields = (x: HomeHero) => { const { previousDesktopImage: _a, previousMobileImage: _b, ...rest } = x; return rest }
  const changedHero = JSON.stringify(fields(h)) !== JSON.stringify(fields(hero))
  const changedTiles = JSON.stringify(t) !== JSON.stringify(tiles)
  const focus = `${h.focalX}% ${h.focalY}%`

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const body: Record<string, unknown> = {}
    if (changedHero) body.homeHero = fields(h)
    if (changedTiles) body.homeTiles = t
    setBusy(true); setError(null)
    try { onSaved(await api.admin.saveSettings(body)) } catch (err) { setError(err); setBusy(false) }
  }
  const restore = (key: 'desktopImage' | 'mobileImage', previous?: string) => previous && set({ [key]: previous })

  return <form onSubmit={save} noValidate className="flex flex-col gap-5">
    {error && <FormAlert error={error} />}
    <Panel title="Hero photo">
      <div className="grid gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          <ImageUploadBox label="Photo for wide screens" value={h.desktopImage} onChange={(url) => set({ desktopImage: url, ...(url ? {} : { mobileImage: '' }) })}
            frameClassName="aspect-[5/4] md:aspect-[16/10]" maxEdge={2400} objectPosition={focus} removeLabel="Use built-in photo"
            hint="Tablets and computers. At least 1800 px wide works best. JPG, PNG or WebP." fallback={<DefaultPhoto label="Built-in photo" />} />
          {hero.previousDesktopImage && hero.previousDesktopImage !== h.desktopImage && <button type="button" onClick={() => restore('desktopImage', hero.previousDesktopImage)} className="btn-reset mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-vb-link hover:bg-vb-wash">
            <RotateCcw size={14} aria-hidden="true" />Restore previous photo</button>}
          {errs.desktopImage && <p role="alert" className="m-0 mt-1 text-[13px] font-medium text-danger">{errs.desktopImage}</p>}
        </div>
        <div>
          {h.desktopImage
            ? <ImageUploadBox label="Photo for phones (optional)" value={h.mobileImage} onChange={(url) => set({ mobileImage: url })} frameClassName="aspect-[4/3]" maxEdge={1600}
              objectPosition={focus} removeLabel="Use the wide photo" hint="Only if the wide photo crops badly on phones." />
            : <p className="m-0 rounded-xl bg-canvas px-3 py-3 text-[13px] text-muted">Upload a photo for wide screens first. You can then add a different crop for phones.</p>}
          {hero.previousMobileImage && hero.previousMobileImage !== h.mobileImage && h.desktopImage && <button type="button" onClick={() => restore('mobileImage', hero.previousMobileImage)} className="btn-reset mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-vb-link hover:bg-vb-wash">
            <RotateCcw size={14} aria-hidden="true" />Restore previous phone photo</button>}
        </div>
      </div>
      {h.desktopImage && <div className="mt-5 grid gap-4 md:grid-cols-2">
        <Field label="Describe the photo" hint="Read aloud by screen readers, e.g. “Maker glazing a bowl at a wheel”." error={errs.imageAlt}>{({ id, describedBy, invalid }) =>
          <input id={id} value={h.imageAlt} maxLength={140} onChange={(e) => set({ imageAlt: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClass} />}</Field>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1.5 text-sm font-semibold text-ink">Focus point</legend>
          <p className="m-0 mb-2 text-xs text-muted">Keeps the important part of the photo in view when it is cropped.</p>
          {(['focalX', 'focalY'] as const).map((k) => <label key={k} className="flex items-center gap-3 text-[13px] text-muted">
            <span className="w-20 shrink-0">{k === 'focalX' ? 'Left ↔ right' : 'Top ↕ bottom'}</span>
            <input type="range" min={0} max={100} step={1} value={h[k]} onChange={(e) => set({ [k]: Number(e.target.value) })} className="min-w-0 flex-1 accent-vb-blue" />
            <span className="w-10 text-right tabular-nums text-ink">{h[k]}%</span>
          </label>)}
          {(errs.focalX || errs.focalY) && <p role="alert" className="m-0 mt-1 text-[13px] text-danger">{errs.focalX || errs.focalY}</p>}
        </fieldset>
      </div>}
    </Panel>

    <Panel title="Hero text and button">
      <p className="m-0 mb-4 text-[13px] text-muted">Leave a field empty to keep the current wording, shown in grey.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Headline" hint={`${h.title.length}/90`} error={errs.title}>{({ id, describedBy, invalid }) =>
          <input id={id} value={h.title} maxLength={90} placeholder={DEFAULT_HERO.title} onChange={(e) => set({ title: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClass} />}</Field>
        <Field label="Text under the headline" hint={`${h.subtitle.length}/240`} error={errs.subtitle}>{({ id, describedBy, invalid }) =>
          <textarea id={id} value={h.subtitle} maxLength={240} rows={3} placeholder={DEFAULT_HERO.subtitle} onChange={(e) => set({ subtitle: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClass.replace('h-12', 'min-h-24 py-2.5')} />}</Field>
        <Field label="Button text" error={errs.ctaText}>{({ id, describedBy, invalid }) =>
          <input id={id} value={h.ctaText} maxLength={30} placeholder={DEFAULT_HERO.ctaText} onChange={(e) => set({ ctaText: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClass} />}</Field>
        <Field label="Button link" hint="A page on VoxBazaar, like /products?tags=personalized" error={errs.ctaUrl}>{({ id, describedBy, invalid }) =>
          <input id={id} value={h.ctaUrl} placeholder={DEFAULT_HERO.ctaUrl} onChange={(e) => set({ ctaUrl: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClass} />}</Field>
      </div>
    </Panel>

    <Panel title="Personalized Gifts tile">
      <div className="max-w-xs">
        <ImageUploadBox label="Tile photo" value={t.personalizedGiftsImage} onChange={(url) => setT({ personalizedGiftsImage: url })} frameClassName="aspect-[4/3]" maxEdge={1200}
          hint="Shown in “Shop by category” on the home page." />
        {errs.personalizedGiftsImage && <p role="alert" className="m-0 mt-1 text-[13px] text-danger">{errs.personalizedGiftsImage}</p>}
      </div>
    </Panel>

    <div className="sticky bottom-0 z-10 -mx-1 flex flex-col-reverse gap-2 border-t border-line bg-white/95 px-1 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
      <a href={href('/')} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-vb-link underline">View home page <ExternalLink size={14} aria-hidden="true" /></a>
      <div className="flex items-center gap-3">
        {(changedHero || changedTiles) && <span className="text-[13px] text-muted">Unpublished changes</span>}
        <button type="submit" className="vbx-btn" disabled={busy || !(changedHero || changedTiles)}>{busy ? 'Publishing…' : 'Save and publish'}</button>
      </div>
    </div>
  </form>
}
