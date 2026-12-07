'use client'
// Homepage hero carousel: an editorial slideshow managed in Marketplace Admin › Content management › Hero carousel.
// Each slide is a large photo with its own optional headline, description and button; the photo is cropped around the
// slide's focal point.
//
// Layout (the same frame and place as the earlier single hero photo): 4:3 on phones, 16:9 on tablets, 5:4 beside the
// homepage headline from lg. From md the slide text sits on a white panel over the photo, so its contrast never depends
// on the photo; on phones it sits below the photo, so the photo stays large. Under the photo: the counter ("01 / 02"),
// a thin line that fills as you move through the slides, and Previous / Next.
//
// Moving between slides: Previous / Next (every screen size), the arrow keys (and Home / End) when the slides have
// focus, a sideways swipe on touch screens, a mouse drag, and a sideways trackpad swipe. Nothing moves on its own.
// - A gesture only becomes a slide change once it is clearly sideways, so vertical page scrolling is never taken over.
// - A drag never follows the link it started on; a click or tap on a button or link never changes the slide.
// - A sideways trackpad swipe over the carousel changes the slide instead of going back in the browser history.
// - One timing for every change (--vb-duration-slide with the app easing). With reduced motion, changes are instant.
// Screen readers: slides out of view are hidden and inert (their buttons can't be reached); after a change they hear
// "Slide 2 of 2: <headline>".
// Loading: the first photo loads first (high priority, eager); the others load once the page has finished loading, or
// as soon as someone reaches for the carousel, so they are ready before they slide in. The frame keeps its shape while
// photos load, so nothing on the page moves.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, ImageIcon } from 'lucide-react'
import { heroObjectPosition, heroSrcSet, isExternalHeroUrl, isHeroCtaUrl, type HeroSlide } from '@voxbazaar/shared'

/** How the slides are laid out: by screen width (the homepage), or fixed to one device (previews in Marketplace Admin). */
export type HeroLayout = 'responsive' | 'desktop' | 'tablet' | 'phone'

/** The hero frame on the homepage, the same as the earlier single hero photo. */
export const HERO_FRAME = 'aspect-[4/3] md:aspect-[16/9] lg:aspect-[5/4]'

const GAP = 16 // px between two slides while they move
const SWIPE = 0.18 // share of the frame a drag must cover to change the slide…
const FLICK = 0.45 // …or a quick flick (px per ms) of at least 40 px

const PANEL = 'absolute bottom-4 left-4 max-w-[min(22rem,calc(100%-2rem))] rounded-xl bg-white/95 px-5 pb-5 pt-4 shadow-[0_16px_40px_-18px_rgba(11,23,48,.5)] backdrop-blur-sm'
const LAYOUTS: Record<HeroLayout, { frame: string; caption: string; headline: string; description: string }> = {
  responsive: {
    frame: HERO_FRAME,
    caption: 'pt-4 md:absolute md:bottom-4 md:left-4 md:max-w-[min(22rem,calc(100%-2rem))] md:rounded-xl md:bg-white/95 md:px-5 md:pb-5 md:pt-4 md:shadow-[0_16px_40px_-18px_rgba(11,23,48,.5)] md:backdrop-blur-sm',
    headline: 'text-[22px] md:text-[21px] lg:text-[22px]',
    description: 'text-[15px] md:text-[14px]',
  },
  desktop: { frame: 'aspect-[5/4]', caption: PANEL, headline: 'text-[22px]', description: 'text-[14px]' },
  tablet: { frame: 'aspect-[16/9]', caption: PANEL, headline: 'text-[21px]', description: 'text-[14px]' },
  phone: { frame: 'aspect-[4/3]', caption: 'pt-4', headline: 'text-[22px]', description: 'text-[15px]' },
}
const TIMING = 'duration-(--vb-duration-slide) ease-vb'
const pad = (n: number) => String(n).padStart(2, '0')

type Gesture = { id: number; x: number; y: number; dx: number; width: number; sideways: boolean; lastX: number; lastT: number; speed: number }

export function HeroCarousel({ slides, sizes, label = 'Featured on VoxBooths', layout = 'responsive', priority = false, activeIndex, className = '' }: {
  slides: HeroSlide[]
  /** The `sizes` attribute for the photos. */
  sizes?: string
  label?: string
  layout?: HeroLayout
  /** The homepage: the first photo is the page's main image, so it loads first. */
  priority?: boolean
  /** Show this slide (Marketplace Admin shows the slide being edited). */
  activeIndex?: number
  className?: string
}) {
  const n = slides.length
  const L = LAYOUTS[layout]
  const [index, setIndex] = useState(0)
  const current = Math.min(index, Math.max(0, n - 1))
  const [announcement, setAnnouncement] = useState('')
  const [warm, setWarm] = useState(false) // load every photo, not just the first
  const viewport = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLUListElement>(null)
  const fill = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const swallowClick = useRef(false)

  const go = useCallback((to: number) => {
    const next = Math.max(0, Math.min(n - 1, to))
    setWarm(true)
    setIndex(next)
    const headline = slides[next]?.headline
    setAnnouncement(`Slide ${next + 1} of ${n}${headline ? `: ${headline}` : ''}`)
  }, [n, slides])
  // The wheel listener is added once; it reads the latest values from here.
  const latest = useRef({ current, go })
  useEffect(() => { latest.current = { current, go } })

  useEffect(() => { if (activeIndex != null && activeIndex >= 0 && activeIndex < n) setIndex(activeIndex) }, [activeIndex, n])

  // Load the other photos once the page has finished loading (or when the browser is idle soon after).
  useEffect(() => {
    if (warm || n < 2) return
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    let idle = 0, timer = 0
    const start = () => { if (w.requestIdleCallback) idle = w.requestIdleCallback(() => setWarm(true), { timeout: 2000 }); else timer = window.setTimeout(() => setWarm(true), 500) }
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true })
    return () => { window.removeEventListener('load', start); if (idle) w.cancelIdleCallback?.(idle); clearTimeout(timer) }
  }, [warm, n])

  // Sideways trackpad swipes (and shift + mouse wheel) change the slide, one slide per swipe. Vertical scrolling and
  // pinch zoom stay with the page. Prevents the browser's swipe-to-go-back while the pointer is over the carousel.
  useEffect(() => {
    const el = viewport.current
    if (!el || n < 2) return
    let sum = 0, used = false, idle = 0
    const onWheel = (e: WheelEvent) => {
      const dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaMode === 2 ? e.deltaX * el.clientWidth : e.deltaX
      if (e.ctrlKey || Math.abs(dx) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      clearTimeout(idle)
      idle = window.setTimeout(() => { sum = 0; used = false }, 200) // the swipe (and its momentum) has ended
      if (used) return
      sum += dx
      if (Math.abs(sum) < 40) return
      used = true
      const { current: at, go: move } = latest.current, to = at + (sum > 0 ? 1 : -1)
      if (to >= 0 && to < n) move(to)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { clearTimeout(idle); el.removeEventListener('wheel', onWheel) }
  }, [n])

  // ---- Touch, pen and mouse drag ----
  const paint = (dx: number, width: number) => {
    track.current?.style.setProperty('--drag', `${dx}px`)
    if (fill.current) fill.current.style.transform = `scaleX(${Math.max(0, Math.min(1, (current + 1 - dx / width) / n))})`
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    swallowClick.current = false
    if (n < 2 || gesture.current || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    setWarm(true)
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, width: e.currentTarget.clientWidth || 1, sideways: false, lastX: e.clientX, lastT: e.timeStamp, speed: 0 }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    const dx = e.clientX - g.x, dy = e.clientY - g.y
    if (!g.sideways) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return // still a tap or a click
      if (Math.abs(dy) >= Math.abs(dx)) { gesture.current = null; return } // scrolling the page: not ours
      g.sideways = true
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.style.cursor = 'grabbing'
      for (const el of [track.current, fill.current]) if (el) el.style.transition = 'none'
    }
    const dt = e.timeStamp - g.lastT
    if (dt > 0) g.speed = 0.7 * ((e.clientX - g.lastX) / dt) + 0.3 * g.speed
    g.lastX = e.clientX; g.lastT = e.timeStamp
    // Past the first or last slide the photo only gives a little, then springs back.
    const pastEnd = (current === 0 && dx > 0) || (current === n - 1 && dx < 0)
    g.dx = pastEnd ? dx * 0.3 : dx
    paint(g.dx, g.width)
  }
  const endGesture = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    gesture.current = null
    if (!g.sideways) return // a tap or click: it reaches the link or button as usual
    swallowClick.current = true // the click that ends a drag must not follow a link
    window.setTimeout(() => { swallowClick.current = false }, 400)
    e.currentTarget.style.cursor = ''
    for (const el of [track.current, fill.current]) if (el) el.style.transition = ''
    track.current?.style.removeProperty('--drag')
    let to = current
    if (!cancelled) {
      const far = Math.abs(g.dx) > g.width * SWIPE
      const flick = Math.abs(g.speed) > FLICK && Math.abs(g.dx) >= 40 && Math.sign(g.speed) === Math.sign(g.dx)
      if (far || flick) to = current + (g.dx < 0 ? 1 : -1)
    }
    to = Math.max(0, Math.min(n - 1, to))
    if (fill.current) fill.current.style.transform = `scaleX(${(to + 1) / n})`
    if (to !== current) go(to)
  }

  // On the slide list and the two arrows only: keys pressed on a slide's button (a link) keep their usual meaning.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (n < 2 || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const to = e.key === 'ArrowLeft' ? current - 1 : e.key === 'ArrowRight' ? current + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null
    if (to === null) return
    e.preventDefault()
    if (to >= 0 && to < n && to !== current) go(to)
  }

  if (!n) return null
  const many = n > 1
  const trackStyle = { '--i': current, transform: `translate3d(calc(var(--i) * (-100% - ${GAP}px) + var(--drag, 0px)), 0, 0)` } as CSSProperties
  const arrow = 'btn-reset grid size-11 shrink-0 place-items-center rounded-full border border-outline bg-white text-ink transition-colors duration-(--vb-duration-fast) ease-vb hover:border-ink aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:border-outline'

  return <section aria-roledescription="carousel" aria-label={label} className={'relative min-w-0 ' + className} onPointerEnter={many ? () => setWarm(true) : undefined} onFocus={many ? () => setWarm(true) : undefined}>
    <div ref={viewport} className={'clip-x outline-offset-4 has-[>ul:focus-visible]:outline-2 has-[>ul:focus-visible]:outline-vb-blue ' + (many ? 'touch-pan-y touch-pinch-zoom select-none md:cursor-grab' : '')}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={(e) => endGesture(e, false)} onPointerCancel={(e) => endGesture(e, true)} onLostPointerCapture={(e) => { if (e.target === e.currentTarget) endGesture(e, true) }}
      onClickCapture={(e) => { if (swallowClick.current && e.detail > 0) { e.preventDefault(); e.stopPropagation(); swallowClick.current = false } }}
      onDragStart={(e) => e.preventDefault()}>
      <ul ref={track} tabIndex={many ? 0 : undefined} aria-label={many ? 'Slides: use the left and right arrow keys to move between them' : undefined} onKeyDown={onKeyDown}
        className={'m-0 flex list-none gap-4 p-0 outline-none will-change-transform transition-transform ' + TIMING} style={trackStyle}>
        {slides.map((s, i) => {
          // A button is shown only with a safe link (the API checks it too; this guards data changed outside the admin).
          const active = i === current, cta = s.cta?.label && isHeroCtaUrl(s.cta.url) ? s.cta : null, text = !!(s.headline || s.description || cta)
          return <li key={s.url + i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`} aria-hidden={!active || undefined} inert={!active || undefined}
            className={'relative w-full shrink-0 transition-opacity ' + TIMING + (active ? ' opacity-100' : ' opacity-40')}>
            <div className={'relative overflow-hidden rounded-2xl bg-photo shadow-[0_22px_44px_-30px_rgba(11,23,48,.55)] ' + L.frame}>
              <SlidePhoto slide={s} sizes={sizes} first={i === 0} priority={priority && i === 0} load={i === 0 || i === current || warm} active={active} />
            </div>
            {text && <div className={L.caption + ' transition-[opacity,translate] ' + TIMING + (active ? ' translate-y-0 opacity-100' : ' translate-y-2 opacity-0')}>
              {s.headline && <p className={'m-0 font-display font-semibold leading-[1.16] tracking-[-.015em] text-ink [text-wrap:balance] ' + L.headline}>{s.headline}</p>}
              {s.description && <p className={'m-0 leading-relaxed text-muted [text-wrap:pretty] ' + (s.headline ? 'mt-1.5 ' : '') + L.description}>{s.description}</p>}
              {cta && <a href={cta.url} draggable={false} className={'vbx-btn min-h-11 px-4 text-[14px] ' + (s.headline || s.description ? 'mt-3.5' : '')}>
                {cta.label}{isExternalHeroUrl(cta.url) ? <ExternalLink size={15} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
              </a>}
            </div>}
          </li>
        })}
      </ul>
    </div>
    {many && <div className="mt-4 flex items-center gap-4">
      <p aria-hidden="true" data-hero-counter="" className="m-0 shrink-0 overflow-hidden text-[14px] font-semibold tabular-nums tracking-[.08em] text-ink">
        {/* The new number rises into place after a change (not on page load). */}
        <span key={current} className={'inline-block ' + (announcement ? 'animate-[vb-hero-count_var(--vb-duration-base)_var(--vb-ease)_both]' : '')}>{pad(current + 1)}</span>
        <span className="font-medium text-muted"> / {pad(n)}</span>
      </p>
      <div aria-hidden="true" className="relative h-0.5 min-w-10 flex-1 overflow-hidden rounded-full bg-line">
        <div ref={fill} className={'absolute inset-0 origin-left rounded-full bg-ink transition-transform ' + TIMING} style={{ transform: `scaleX(${(current + 1) / n})` }} />
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" className={arrow} aria-label="Previous slide" aria-disabled={current === 0 || undefined} onKeyDown={onKeyDown} onClick={() => { if (current > 0) go(current - 1) }}><ChevronLeft size={20} aria-hidden="true" /></button>
        <button type="button" className={arrow} aria-label="Next slide" aria-disabled={current === n - 1 || undefined} onKeyDown={onKeyDown} onClick={() => { if (current < n - 1) go(current + 1) }}><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
    </div>}
    {many && <p className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>}
  </section>
}

/** One slide's photo: cropped around its focal point, settling from a slight zoom as its slide arrives. */
function SlidePhoto({ slide, sizes, first, priority, load, active }: { slide: HeroSlide; sizes?: string; first: boolean; priority: boolean; load: boolean; active: boolean }) {
  const img = useRef<HTMLImageElement>(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    setFailed(false)
    const el = img.current
    if (!el) return
    // Server-rendered photos start visible (they show without JavaScript). A later photo that is still downloading
    // fades in once it has arrived; one that failed before hydration never reached onError, so check it here.
    if (!el.complete) { if (!first) setLoading(true); return }
    if (!el.naturalWidth) setFailed(true)
  }, [slide.url, first])
  if (failed) return <div className="vb-photo-fallback" role="img" aria-label={slide.alt}><ImageIcon strokeWidth={1.5} aria-hidden="true" /></div>
  return <img ref={img} src={slide.url} srcSet={heroSrcSet(slide)} sizes={sizes} alt={slide.alt} width={slide.width} height={slide.height}
    loading={load ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : first ? undefined : 'low'} decoding="async" draggable={false}
    onLoad={() => setLoading(false)} onError={() => { setLoading(false); setFailed(true) }}
    style={{ objectPosition: heroObjectPosition(slide) }}
    className={'block size-full object-cover transition-[scale,opacity] ' + TIMING + (active ? ' scale-100' : ' scale-[1.04]') + (loading ? ' opacity-0' : ' opacity-100')} />
}
