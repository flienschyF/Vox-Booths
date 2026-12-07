'use client'
// Homepage hero carousel (images from Marketplace Admin › Content management › Hero carousel). It sits in the same frame
// as the single hero photo did (4:3 on phones, 16:9 on tablets, 5:4 beside the headline from lg, same corners), and the
// caption card passed as `overlay` stays on top of every slide.
// - Phones: swipe (native scroll snapping). Tablets and desktop: arrow buttons, or drag with the mouse.
// - The "1/2" indicator follows every change. Nothing moves on its own.
// - Keyboard: the slide strip and the arrows take focus; Left/Right/Home/End change slides. Screen readers hear
//   "Slide 2 of 2" after a change; slides out of view are hidden from them.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { heroSrcSet, type HeroImage } from '@voxbazaar/shared'
import { Media } from './Cards'

/** The hero frame, the same as the earlier single hero photo. */
export const HERO_FRAME = 'aspect-[4/3] md:aspect-[16/9] lg:aspect-[5/4]'

const arrow = 'btn-reset absolute top-1/2 z-10 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow-[0_2px_12px_rgba(0,0,0,.18)] transition-opacity hover:bg-white disabled:pointer-events-none disabled:opacity-0 md:grid motion-reduce:transition-none'

export function HeroCarousel({ images, sizes, overlay, label = 'Featured on VoxBooths', className = '' }: { images: HeroImage[]; sizes?: string; overlay?: ReactNode; label?: string; className?: string }) {
  const n = images.length
  const track = useRef<HTMLUListElement>(null)
  const [index, setIndex] = useState(0)
  const [moved, setMoved] = useState(false) // announce only after someone changes the slide
  const drag = useRef<{ x: number; left: number; id: number } | null>(null)

  const go = useCallback((i: number, smooth = true) => {
    const el = track.current
    if (!el || !n) return
    const next = Math.max(0, Math.min(n - 1, i))
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: next * el.clientWidth, behavior: smooth && !reduce ? 'smooth' : 'auto' })
    setIndex(next); setMoved(true)
  }, [n])

  // Follow swipes and scroll snapping; keep the current slide in place when the frame changes size.
  useEffect(() => {
    const el = track.current
    if (!el) return
    let frame = 0
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (el.clientWidth && !drag.current) setIndex(Math.min(n - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)))) }) }
    const onResize = () => el.scrollTo({ left: Math.round(el.scrollLeft / Math.max(1, el.clientWidth)) * el.clientWidth })
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(frame); el.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize) }
  }, [n])

  // A new list (for example a preview in Marketplace Admin) starts at its first image.
  useEffect(() => { if (index > n - 1) go(0, false) }, [n, index, go])

  // Mouse drag on desktop. Touch and pen use the browser's own scrolling, which already snaps.
  const onPointerDown = (e: PointerEvent<HTMLUListElement>) => {
    const el = track.current
    if (!el || e.pointerType !== 'mouse' || e.button !== 0 || n < 2) return
    drag.current = { x: e.clientX, left: el.scrollLeft, id: e.pointerId }
    el.style.scrollSnapType = 'none'
    el.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent<HTMLUListElement>) => {
    const el = track.current, d = drag.current
    if (el && d && d.id === e.pointerId) el.scrollLeft = d.left - (e.clientX - d.x)
  }
  const endDrag = (e: PointerEvent<HTMLUListElement>) => {
    const el = track.current, d = drag.current
    if (!el || !d || d.id !== e.pointerId) return
    drag.current = null
    el.style.scrollSnapType = ''
    const dx = e.clientX - d.x, start = Math.round(d.left / el.clientWidth)
    // A short drag (a fifth of the frame) is enough to move one slide in that direction.
    go(Math.abs(dx) > el.clientWidth / 5 ? start + (dx < 0 ? 1 : -1) : start)
  }
  const onKey = (e: KeyboardEvent) => {
    const k = e.key
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(k)) return
    e.preventDefault()
    go(k === 'ArrowLeft' ? index - 1 : k === 'ArrowRight' ? index + 1 : k === 'Home' ? 0 : n - 1)
  }

  if (!n) return null
  return <section aria-roledescription="carousel" aria-label={label} onKeyDown={n > 1 ? onKey : undefined}
    className={'relative overflow-hidden rounded-2xl bg-photo ' + HERO_FRAME + ' ' + className}>
    <ul ref={track} tabIndex={n > 1 ? 0 : undefined} aria-label={n > 1 ? `${label}: use the arrow keys to change the photo` : undefined}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag} onDragStart={(e) => e.preventDefault()}
      className={'scroll-row m-0 flex size-full list-none snap-x snap-mandatory p-0 outline-offset-[-3px] focus-visible:outline-2 focus-visible:outline-vb-blue ' + (n > 1 ? 'cursor-grab select-none active:cursor-grabbing' : '')}>
      {images.map((img, i) => <li key={img.url + i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`} aria-hidden={i !== index || undefined}
        className="size-full shrink-0 snap-center snap-always">
        <Media eager={i === 0} src={img.url} srcSet={heroSrcSet(img)} sizes={sizes} alt={img.alt} className="size-full" />
      </li>)}
    </ul>
    {overlay}
    {n > 1 && <>
      <span aria-hidden="true" className="absolute right-3 top-3 z-10 rounded-full bg-[#0B1730]/70 px-2.5 py-1 text-xs font-semibold tabular-nums tracking-wide text-white">{index + 1}/{n}</span>
      <button type="button" className={arrow + ' left-3'} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous photo"><ChevronLeft size={22} aria-hidden="true" /></button>
      <button type="button" className={arrow + ' right-3'} onClick={() => go(index + 1)} disabled={index === n - 1} aria-label="Next photo"><ChevronRight size={22} aria-hidden="true" /></button>
      <p className="sr-only" aria-live={moved ? 'polite' : 'off'} aria-atomic="true">{`Slide ${index + 1} of ${n}`}</p>
    </>}
  </section>
}
