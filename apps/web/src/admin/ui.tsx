'use client'
// Marketplace Admin dialogs: keyboard-trapped, close on Esc, return focus to the control that opened them.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Lock, Search, X } from 'lucide-react'
import { can } from '@voxbazaar/shared'
import { useSession } from '../state/session'
import { href } from '../lib/router'
import { Panel } from '../seller/ui'

/** Sections a role can't use show a short explanation instead of calling an API that would answer 403. The API still enforces access. */
export function RequirePermission({ perm, section, children }: { perm: string; section: string; children: ReactNode }) {
  const { user } = useSession()
  if (can(user, perm as any)) return <>{children}</>
  return <Panel><div className="flex flex-col items-start gap-3 py-4">
    <Lock size={22} aria-hidden="true" className="text-muted" />
    <h1 className="m-0 font-sans text-xl font-bold tracking-normal text-ink">{section} isn’t part of your role</h1>
    <p className="m-0 max-w-[36rem] text-sm text-muted">Ask a Super Admin if you need access. You can still use the sections in the menu.</p>
    <a href={href('/admin')} className="vbx-btn-outline no-underline">Back to overview</a>
  </div></Panel>
}

export function SearchField({ label, value, onChange, placeholder, className = '' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return <label className={'flex h-11 items-center gap-2 rounded-xl border border-outline bg-white px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-vb-blue ' + className}>
    <Search size={17} aria-hidden="true" className="shrink-0 text-muted" /><span className="sr-only">{label}</span>
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-full min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none md:text-[15px]" />
  </label>
}

/** Success message that takes focus after an action, because the row that opened the dialog may have moved or closed. */
export function useAnnounce() {
  const [notice, setNotice] = useState('')
  const ref = useRef<HTMLParagraphElement>(null)
  const announce = (msg: string) => { setNotice(msg); setTimeout(() => ref.current?.focus(), 60) }
  const node = <p ref={ref} tabIndex={-1} role="status" className={'m-0 rounded-xl bg-success-wash px-4 py-3 text-sm font-semibold text-success outline-offset-2 ' + (notice ? '' : 'sr-only')}>{notice}</p>
  return [node, announce] as const
}

// Open dialogs, innermost last: only the top one reacts to Esc and traps Tab.
const stack: object[] = []

function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const token = {}
    stack.push(token)
    const opener = document.activeElement as HTMLElement | null
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const preferred = ref.current?.querySelector<HTMLElement>('[data-autofocus]') || ref.current?.querySelector<HTMLElement>('button, a, input, select, textarea')
    preferred?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== token) return
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea')]
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { stack.splice(stack.indexOf(token), 1); document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); opener?.focus?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return ref
}

/** Right-hand panel on tablet and desktop, full-height sheet on phones. */
export function SidePanel({ title, subtitle, onClose, children, footer }: { title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useDialog(onClose)
  return <div className="fixed inset-0 z-50">
    <button type="button" tabIndex={-1} aria-label="Close panel" onClick={onClose} className="btn-reset absolute inset-0 bg-[#0B1730]/45" />
    <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="side-panel-title" className="absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-[-12px_0_32px_rgba(16,36,72,.18)] sm:w-[min(480px,92vw)]">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3 md:px-5">
        <div className="min-w-0 pt-1"><h2 id="side-panel-title" className="m-0 font-sans text-[17px] font-bold tracking-normal text-ink">{title}</h2>{subtitle && <p className="m-0 mt-0.5 text-[13px] text-muted">{subtitle}</p>}</div>
        <button type="button" onClick={onClose} aria-label="Close" className="btn-reset grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#F0F4FA]"><X size={20} /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 md:px-5">{children}</div>
      {footer && <div className="shrink-0 border-t border-line px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom))] md:px-5">{footer}</div>}
    </div>
  </div>
}

export function ConfirmDialog({ title, children, onClose, actions }: { title: ReactNode; children?: ReactNode; onClose: () => void; actions: ReactNode }) {
  const ref = useDialog(onClose)
  return <div className="vb-dialog-backdrop fixed inset-0 z-[60] grid place-items-center bg-[#0B1730]/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <section ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="vb-dialog max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-[0_20px_50px_rgba(16,36,72,.25)]">
      <h2 id="confirm-title" className="m-0 font-sans text-lg font-bold tracking-normal text-ink">{title}</h2>
      <div className="mt-2 text-sm leading-relaxed text-muted">{children}</div>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{actions}</div>
    </section>
  </div>
}
