import Image from 'next/image'
import { href } from '../lib/router'
import { eyebrow, pillPrimary } from './ui'

/**
 * "For makers" band: a rounded cream card, copy on the left, a maker-at-work photo on the right ~45% that fades
 * into the cream (the same technique as the hero; docs/DESIGN_BRIEF.md allows the fade here and in the hero only).
 * Phone: photo on top with a short vertical fade, copy below.
 * The photo is an AI-generated PLACEHOLDER: replace it with a real, licensed maker photo before launch.
 */
const PLACEHOLDER = { src: '/images/placeholders/sell-band-maker.jpg', alt: 'A potter shaping a vase on a wheel in a sunny studio, with a camera on a tripod set up to stream her work' }

/** `photo` comes from Marketplace Admin › Site images (slot home.sellerInvite); the placeholder is used until one is uploaded. */
export function SellBand({ photo }: { photo?: { src: string | null; alt: string } } = {}) {
  const img = photo?.src ? { src: photo.src, alt: photo.alt } : PLACEHOLDER
  return <section aria-labelledby="sell-title" className="mx-auto mt-6 max-w-[1240px] px-4 md:mt-4 md:px-6">
    <div className="relative isolate flex flex-col overflow-hidden rounded-2xl bg-cream md:min-h-[340px] md:flex-row md:items-center">
      <div className="relative h-[200px] md:absolute md:inset-y-0 md:right-0 md:h-auto md:w-[45%]">
        <Image src={img.src} alt={img.alt}
          fill sizes="(min-width: 1280px) 560px, (min-width: 768px) 45vw, 100vw" className="object-cover object-[60%_45%] md:object-[58%_50%]" />
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-14 bg-[linear-gradient(to_bottom,rgba(245,241,234,0),#F5F1EA)] md:inset-y-0 md:left-0 md:right-auto md:h-auto md:w-[45%] md:bg-[linear-gradient(to_right,#F5F1EA_0%,rgba(245,241,234,.7)_35%,rgba(245,241,234,0)_100%)]" />
      </div>
      <div className="relative min-w-0 p-[22px] pt-2 md:w-[60%] md:py-12 md:pl-12 md:pr-8">
        <p className={eyebrow}>For makers</p>
        <h2 id="sell-title" className="m-0 mt-1.5 font-display text-[26px] font-normal leading-[1.1] text-navy md:mt-2 md:text-[36px]">Open your booth. Sell live.</h2>
        <p className="m-0 mt-2 max-w-[520px] text-[14px] leading-relaxed text-[#3D372F] md:mt-3 md:text-[16px]">A store open 24/7, your own live store hours, and promoted Bazaar Days every month. We help you set up.</p>
        <a href={href('/sell#founding')} className={'mt-5 min-h-12 w-full md:mt-6 md:w-auto md:min-h-[52px] md:px-7 ' + pillPrimary}>Become a Founding Maker <span aria-hidden="true">→</span></a>
      </div>
    </div>
  </section>
}
