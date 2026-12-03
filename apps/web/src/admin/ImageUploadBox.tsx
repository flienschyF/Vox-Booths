'use client'
// One photo slot for Marketplace Admin content (hero, category, tile, listing photo). Click or drop a file: it is
// checked, shown at once as a preview, optimised (resized, re-encoded, metadata stripped) and uploaded with progress.
// The uploaded URL is handed to `onChange`; nothing is published until the page's own Save button is used.
import { useEffect, useId, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react'
import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react'
import { api } from '../api'
import { Media } from '../components/Cards'
import { ConfirmDialog } from './ui'

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_SOURCE_BYTES = 25 * 1024 * 1024 // a phone photo before optimisation; the API takes up to 10 MB after it

/** Why a chosen file can't be used, or null. JPG, PNG and WebP only (the API also checks the bytes). */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return 'Use a JPG, PNG or WebP photo.'
  if (file.size > MAX_SOURCE_BYTES) return 'This photo is larger than 25 MB. Choose a smaller one.'
  if (file.size === 0) return 'This file is empty.'
  return null
}

type Props = {
  label: string                   // what the photo is, for the button and screen readers: "Hero photo for wide screens"
  value: string                   // current (saved or staged) URL, '' for none
  onChange: (url: string) => void // after a successful upload, or '' after Remove
  frameClassName: string          // the slot's size/ratio, matching where the photo appears on the site
  maxEdge?: number
  hint?: ReactNode
  removeLabel?: string
  onError?: (message: string) => void
  fallback?: ReactNode            // what an empty slot shows on the site (e.g. the built-in default photo)
  objectPosition?: string         // e.g. '70% 40%': the focal point the site uses for this photo
}

export function ImageUploadBox({ label, value, onChange, frameClassName, maxEdge = 2000, hint, removeLabel = 'Remove', onError, fallback, objectPosition }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const hintId = useId(), errorId = useId()
  const [preview, setPreview] = useState('')     // object URL of the file being uploaded
  const [stage, setStage] = useState<'' | 'optimising' | 'uploading'>('')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const fail = (message: string) => { setError(message); onError?.(message) }
  const take = async (file: File | undefined) => {
    if (!file || stage) return
    const problem = photoProblem(file)
    if (problem) { fail(problem); return }
    setError(''); setProgress(0); setStage('optimising'); setPreview(URL.createObjectURL(file))
    try {
      const { url } = await api.media.upload(file, { maxEdge, onProgress: (p: number) => { setStage('uploading'); setProgress(p) } })
      onChange(url)
    } catch (e: any) {
      fail(e?.message || 'The photo could not be uploaded. Try again.')
    } finally {
      setStage(''); setPreview('')
      if (input.current) input.current.value = ''
    }
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files?.[0]) }
  const shown = preview || value
  const busy = !!stage
  const pct = Math.round(progress * 100)

  return <div className="flex flex-col gap-2">
    <div style={objectPosition ? ({ '--vb-focus': objectPosition } as CSSProperties) : undefined} className={'relative overflow-hidden rounded-xl border bg-photo ' + (dragging ? 'border-vb-blue ring-2 ring-vb-blue/30 ' : error ? 'border-danger ' : 'border-line ') + frameClassName}
      onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      {shown
        ? <Media src={shown} alt="" eager className={'size-full [&_img]:[object-position:var(--vb-focus,50%_50%)] ' + (busy ? 'opacity-60' : '')} />
        : fallback ?? <span className="grid size-full place-items-center text-muted"><ImagePlus size={26} aria-hidden="true" /></span>}
      {/* The whole slot is the upload button: clicking it opens the file picker (camera roll on phones). */}
      <button type="button" onClick={() => input.current?.click()} disabled={busy} aria-describedby={[hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined}
        className="btn-reset group absolute inset-0 flex items-end justify-start p-2 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-vb-blue disabled:cursor-progress">
        <span className="sr-only">{value ? `Replace ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}</span>
        {!busy && <span aria-hidden="true" className={'inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/95 px-3 text-[13px] font-semibold text-ink shadow-sm transition-opacity ' + (value ? 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 max-md:opacity-100' : '')}>
          {value ? <><RefreshCw size={14} /> Replace</> : <><ImagePlus size={14} /> Upload photo</>}
        </span>}
      </button>
      {busy && <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-lg bg-white/95 px-3 py-2 shadow-sm">
        <p className="m-0 text-xs font-semibold text-ink" aria-live="polite">{stage === 'optimising' ? 'Optimising photo…' : `Uploading… ${pct}%`}</p>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label={`Uploading ${label.toLowerCase()}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={stage === 'uploading' ? pct : undefined}>
          <div className={'h-full rounded-full bg-vb-blue transition-[width] ' + (stage === 'optimising' ? 'w-1/4 animate-pulse' : '')} style={stage === 'uploading' ? { width: pct + '%' } : undefined} />
        </div>
      </div>}
      <input ref={input} type="file" accept={PHOTO_TYPES.join(',')} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => take(e.target.files?.[0])} />
    </div>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 text-xs text-muted">
        <b className="block text-[13px] font-semibold text-ink">{label}</b>
        {hint && <span id={hintId}>{hint}</span>}
      </div>
      {value && !busy && <button type="button" onClick={() => setConfirm(true)} className="btn-reset inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-danger hover:bg-danger-wash">
        <Trash2 size={14} aria-hidden="true" />{removeLabel}<span className="sr-only"> {label.toLowerCase()}</span>
      </button>}
    </div>
    {error && <p id={errorId} role="alert" className="m-0 text-[13px] font-medium text-danger">{error}</p>}
    {confirm && <ConfirmDialog title={`${removeLabel} ${label.toLowerCase()}?`} onClose={() => setConfirm(false)}
      actions={<><button type="button" className="vbx-btn-outline" onClick={() => setConfirm(false)} data-autofocus>Keep it</button>
        <button type="button" className="vbx-btn border-danger bg-danger hover:border-danger hover:bg-danger" onClick={() => { setConfirm(false); onChange('') }}>{removeLabel}</button></>}>
      The photo is taken off when you save. You can upload it again later.
    </ConfirmDialog>}
  </div>
}
