'use client'
// Marketplace Admin image picker: a large drop area ("Drag and drop your image here or" + "Upload Your Image") that
// opens the device's own file picker on click or tap (desktop, laptop, phone camera roll), and a preview with Replace
// and Remove once an image is chosen. Saving is the caller's job, so nothing goes live until the admin confirms.
import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { ImageUp, RefreshCw, Trash2 } from 'lucide-react'
import { ACCEPT_ATTR, ImageCheckError, prepareImage, uploadPrepared, type PreparedImage } from '../lib/imageUpload'

type Props = {
  /** Names the image for screen readers, e.g. "Hero photo". */
  label: string
  previewSrc?: string | null
  /** Width / height of the frame the image is shown in on the website. */
  aspect?: number
  fit?: 'cover' | 'contain'
  hint?: ReactNode
  /** Shown on the preview when the image is chosen but not saved yet. */
  badge?: ReactNode
  busy?: boolean
  disabled?: boolean
  onPick: (file: File) => void
  onRemove?: () => void
  removeLabel?: string
  className?: string
}

export function ImageDropzone({ label, previewSrc, aspect = 4 / 3, fit = 'cover', hint, badge, busy, disabled, onPick, onRemove, removeLabel = 'Remove', className = '' }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const hintId = useId()
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const off = disabled || busy
  const open = () => { if (!off) input.current?.click() }
  const take = (files: FileList | null | undefined) => { const f = files?.[0]; if (f && !off) onPick(f) }
  const drag = {
    onDragEnter: (e: DragEvent) => { e.preventDefault(); depth.current++; if (!off) setOver(true) },
    onDragOver: (e: DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = off ? 'none' : 'copy' },
    onDragLeave: () => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false) },
    onDrop: (e: DragEvent) => { e.preventDefault(); depth.current = 0; setOver(false); take(e.dataTransfer.files) },
  }
  const picker = <input ref={input} type="file" accept={ACCEPT_ATTR} className="sr-only" tabIndex={-1} aria-hidden="true" disabled={off}
    onChange={(e) => { take(e.target.files); e.target.value = '' }} />
  const ring = over ? 'border-vb-blue bg-vb-wash' : 'border-outline'

  if (previewSrc) return <div className={'flex flex-col gap-2 ' + className} {...drag}>
    <div className={`relative overflow-hidden rounded-xl border-2 ${over ? 'border-vb-blue' : 'border-transparent'} bg-photo`} style={{ aspectRatio: String(aspect) }}>
      <img src={previewSrc} alt={`${label} preview`} className={`size-full ${fit === 'contain' ? 'object-contain' : 'object-cover'}`} />
      {badge && <span className="absolute left-2 top-2 rounded-full bg-surface/95 px-2.5 py-1 text-xs font-bold text-ink shadow-[0_2px_8px_rgba(0,0,0,.12)]">{badge}</span>}
      {over && <span className="absolute inset-0 grid place-items-center bg-vb-blue/70 text-sm font-bold text-white">Drop to replace</span>}
      {busy && <span role="status" className="absolute inset-0 grid place-items-center bg-surface/70 text-sm font-bold text-ink">Working…</span>}
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="vbx-btn-outline min-h-11 flex-1" onClick={open} disabled={off}><RefreshCw size={16} aria-hidden="true" /> Replace<span className="sr-only"> {label}</span></button>
      {onRemove && <button type="button" className="vbx-btn-outline min-h-11 flex-1 text-danger hover:border-danger hover:text-danger" onClick={onRemove} disabled={off}><Trash2 size={16} aria-hidden="true" /> {removeLabel}<span className="sr-only"> {label}</span></button>}
    </div>
    {hint && <p id={hintId} className="m-0 text-xs leading-relaxed text-muted">{hint}</p>}
    {picker}
  </div>

  return <div className={className}>
    <div {...drag} onClick={(e) => { if (e.target === e.currentTarget || !(e.target as HTMLElement).closest('button')) open() }}
      className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors md:py-10 ${ring} ${off ? 'cursor-not-allowed opacity-60' : 'hover:border-vb-blue hover:bg-vb-wash'}`}
      style={{ minHeight: 180 }}>
      <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-vb-wash text-vb-blue-text"><ImageUp size={26} /></span>
      <p className="m-0 text-[15px] font-medium text-ink">{busy ? 'Preparing your image…' : 'Drag and drop your image here or'}</p>
      <button type="button" className="vbx-btn min-h-12" onClick={(e) => { e.stopPropagation(); open() }} disabled={off} aria-describedby={hint ? hintId : undefined}>
        Upload Your Image<span className="sr-only"> for {label}</span>
      </button>
      {hint && <p id={hintId} className="m-0 max-w-[30rem] text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
    {picker}
  </div>
}

/** A picked image that is previewed but not saved yet. `upload()` sends it (and its smaller copies) to storage. */
export function usePendingImage(options: Parameters<typeof prepareImage>[1] = {}) {
  const [pending, setPending] = useState<PreparedImage | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<any>(null)
  const latest = useRef<PreparedImage | null>(null)
  useEffect(() => () => latest.current?.release(), [])
  const set = (p: PreparedImage | null) => { latest.current?.release(); latest.current = p; setPending(p) }
  const pick = async (file: File) => {
    setError(null); setPreparing(true)
    try { set(await prepareImage(file, options)) }
    catch (e) { setError(e instanceof ImageCheckError ? { message: e.message } : e) }
    finally { setPreparing(false) }
  }
  return { pending, preparing, error, setError, pick, clear: () => { set(null); setError(null) }, upload: () => uploadPrepared(pending!) }
}
