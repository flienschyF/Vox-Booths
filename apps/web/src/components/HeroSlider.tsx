'use client'
// Homepage hero slider (slides from Marketplace Admin › Homepage hero). It fills the photo frame beside the headline and
// search; the headline, search and buttons stay put, so the page heading and search never move.
// - Phones: swipe (native scroll snapping, so it feels like the rest of the device). Tablets and desktop: arrows and dots.
// - Plays on its own every few seconds, except for people who ask for reduced motion (it starts paused for them). It also
//   holds while the pointer or keyboard focus is on it and while the tab is hidden, and stops for good once someone moves
//   it themselves. The Pause/Play button is always there (WCAG 2.2.2).
// - Keyboard: Tab reaches the slide's button and the controls; Left/Right (and Home/End) change slides while focus is in
//   the slider. Slides out of view are inert, so Tab never lands on a hidden button. Screen readers hear "Slide 2 of 3"
//   when a slide changes by hand (not while it plays on its own).
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { HERO_SLIDE_LIMITS, type HeroSlide } from '@voxbazaar/shared'
import { Media } from './Cards'
import { href } from '../lib/router'

/** The hero frame: 4:3 on phones, 16:9 on tablets, 5:4 beside the headline from lg (the same as the single hero photo). */
export const HERO_FRAME = 'aspect-[4/3] md:aspect-[16/9] lg:aspect-[5/4]'

const srcSetOf = (img: HeroSlide['image']) => {
  const all = [...(img.variants || []), { url: img.url, width: img.width }].filter((v) => v.url && v.width > 0).sort((a, b) => a.width - b.width)
  return all.length > 1 ? all.map((v) => `${v.url} ${v.width}w`).join(', ') : undefined
}
const linkHref = (url: string) => (url.startsWith('/') ? href(url) : url)

/** Caption card: below the photo on phones, on the photo's lower-left corner from md. */
export function HeroCaption({ label, title, body, button, tabbable = true }: { label?: string; title: string; body?: string; button?: HeroSlide['button']; tabbable?: boolean }) {
  return <div className="mt-3 rounded-xl bg-white px-4 py-3 shadow-[0_3px_18px_rgba(0,0,0,.08)] md:absolute md:bottom-3 md:left-3 md:mt-0 md:max-w-[min(22rem,calc(100%-24px))] md:bg-white/95 md:shadow-[0_3px_18px_rgba(0,0,0,.12)]">
    {label && <span className="block text-[10px] font-bold uppercase tracking-[.12em] text-vb-link">{label}</span>}
    <b className="mt-1 block text-[15px] leading-snug text-ink md:text-sm">{title}</b>
    {body && <p className="m-0 mt-1 text-[13px] leading-relaxed text-muted">{body}</p>}
    {button && <a href={linkHref(button.url)} tabIndex={tabbable ? undefined : -1} className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-vb-link no-underline hover:underline">{button.label} <ArrowRight size={15} aria-hidden="true" /></a>}
  </div>
}

/** One slide's picture and caption, as on the homepage. Also used for the preview in Marketplace Admin. */
export function HeroSlideView({ slide, eager = false, sizes, tabbable = true, imageSrc }: { slide: Pick<HeroSlide, 'image' | 'label' | 'title' | 'body' | 'button'>; eager?: boolean; sizes?: string; tabbable?: boolean; imageSrc?: string | null }) {
  return <div className="relative">
    <div className={'relative overflow-hidden rounded-2xl bg-photo ' + HERO_FRAME}>
      <Media eager={eager} src={imageSrc ?? slide.image.url} srcSet={imageSrc ? undefined : srcSetOf(slide.image)} sizes={sizes} alt={slide.image.alt} className="size-full" />
    </div>
    <HeroCaption label={slide.label} title={slide.title} body={slide.body} button={slide.button} tabbable={tabbable} />
  </div>
}

const ctrl = 'btn-reset grid size-11 shrink-0 place-items-center rounded-full border border-outline bg-white text-ink hover:border-vb-blue hover:text-vb-blue disabled:opacity-40'

export function HeroSlider({ slides, sizes, label = 'Featured on VoxBazaar' }: { slides: HeroSlide[]; sizes?: string; label?: string }): ReactNode {
  const n = slides.length
  const track = useRef<HTMLUListElement>(null)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)       // the Pause button, or reduced motion, or after moving it by hand
  const [holding, setHolding] = useState(false)     // pointer over it or focus inside it
  const [hidden, setHidden] = useState(false)       // the browser tab isn't visible
  const [announce, setAnnounce] = useState(false)   // say the slide change (only for changes made by hand)
  const reduced = useRef(false)
  const playButton = useRef<HTMLButtonElement>(null)

  // Read the motion preference after mount (never during render: that would differ from the server HTML).
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduced.current = mq.matches
    if (mq.matches) setPaused(true)
    const onChange = () => { reduced.current = mq.matches; if (mq.matches) setPaused(true) }
    mq.addEventListener?.('change', onChange)
    const onVisibility = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', onVisibility)
    return () => { mq.removeEventListener?.('change', onChange); document.removeEventListener('visibilitychange', onVisibility) }
  }, [])

  const go = useCallback((i: number) => {
    const el = track.current
    if (!el || !n) return
    const next = (i + n) % n
    el.scrollTo({ left: next * el.clientWidth, behavior: reduced.current ? 'auto' : 'smooth' })
    setIndex(next)
  }, [n])
  const byHand = (i: number) => { setPaused(true); setAnnounce(true); go(i) }

  // Follow swipes and scroll snapping.
  useEffect(() => {
    const el = track.current
    if (!el) return
    let frame = 0
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (el.clientWidth) setIndex(Math.min(n - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)))) }) }
    const onResize = () => el.scrollTo({ left: Math.round(el.scrollLeft / Math.max(1, el.clientWidth)) * el.clientWidth })
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(frame); el.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize) }
  }, [n])

  // Play on its own.
  useEffect(() => {
    if (n < 2 || paused || holding || hidden) return
    const t = window.setTimeout(() => { setAnnounce(false); go(index + 1) }, HERO_SLIDE_LIMITS.intervalSeconds * 1000)
    return () => window.clearTimeout(t)
  }, [n, paused, holding, hidden, index, go])

  if (!n) return null
  const onKey = (e: KeyboardEvent) => {
    const k = e.key
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(k)) return
    e.preventDefault()
    byHand(k === 'ArrowLeft' ? index - 1 : k === 'ArrowRight' ? index + 1 : k === 'Home' ? 0 : n - 1)
  }
  const current = slides[index]!
  return <section aria-roledescription="carousel" aria-label={label} className="min-w-0" onKeyDown={n > 1 ? onKey : undefined}
    onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHolding(true) }} onPointerLeave={() => setHolding(false)}
    onFocus={(e) => setHolding(e.target !== playButton.current)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHolding(false) }}>
    <ul ref={track} className="scroll-row m-0 flex list-none snap-x snap-mandatory p-0" onPointerDown={(e) => { if (e.pointerType !== 'mouse') setPaused(true) }}>
      {slides.map((s, i) => <li key={s.id} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`} inert={i !== index}
        className="w-full shrink-0 snap-center snap-always">
        <HeroSlideView slide={s} eager={i === 0} sizes={sizes} tabbable={i === index} />
      </li>)}
    </ul>
    {n > 1 && <div className="mt-3 flex items-center justify-between gap-3">
      <button ref={playButton} type="button" className={ctrl} onClick={() => { setAnnounce(false); setPaused((p) => !p) }} aria-label={paused ? 'Play slides' : 'Pause slides'}>
        {paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
      </button>
      <ol className="m-0 flex list-none items-center gap-1 p-0" aria-label="Choose a slide">
        {slides.map((s, i) => <li key={s.id}><button type="button" onClick={() => byHand(i)} aria-label={`Slide ${i + 1}: ${s.title}`} aria-current={i === index ? 'true' : undefined}
          className="btn-reset grid size-6 place-items-center rounded-full">
          <span aria-hidden="true" className={'block h-2 rounded-full transition-all duration-(--vb-duration-slow) motion-reduce:transition-none ' + (i === index ? 'w-6 bg-vb-blue' : 'w-2 bg-[#9AA6B8]')} />
        </button></li>)}
      </ol>
      <div className="flex gap-2 max-md:invisible max-md:w-11">
        <button type="button" className={ctrl + ' max-md:hidden'} onClick={() => byHand(index - 1)} aria-label="Previous slide"><ChevronLeft size={20} aria-hidden="true" /></button>
        <button type="button" className={ctrl + ' max-md:hidden'} onClick={() => byHand(index + 1)} aria-label="Next slide"><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
    </div>}
    <p className="sr-only" aria-live={announce ? 'polite' : 'off'} aria-atomic="true">{`Slide ${index + 1} of ${n}: ${current.title}`}</p>
  </section>
}
