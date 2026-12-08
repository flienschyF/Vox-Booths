import { href } from '../lib/router'
import { eyebrow, pillPrimary } from './ui'

/** Founding Maker offer text is a placeholder until Voxlumedia approves the wording. */
export const FOUNDING_MAKER_OFFER_PLACEHOLDER = '[Founding offer, pending Voxlumedia approval]'

export function SellBand() {
  return <section aria-labelledby="sell-title" className="mx-auto mt-6 max-w-[1240px] px-4 md:mt-0 md:px-6 md:pb-6">
    <div className="flex flex-col gap-3.5 rounded-[14px] bg-cream p-[22px] md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-6 md:rounded-2xl md:p-10">
      <div className="min-w-0 md:flex-[1_1_520px]">
        <p className={eyebrow}>For makers</p>
        <h2 id="sell-title" className="m-0 mt-1.5 font-display text-[26px] font-normal leading-[1.1] text-navy md:mt-2 md:text-[36px]">Open your booth. Sell live.</h2>
        <p className="m-0 mt-2 max-w-[560px] text-[14px] text-[#3D372F] md:mt-2.5 md:text-[15px]">A store open 24/7, your own live store hours, and promoted Bazaar Days every month. We help you set up. {FOUNDING_MAKER_OFFER_PLACEHOLDER}</p>
      </div>
      <a href={href('/sell#founding')} className={'min-h-12 md:min-h-[50px] md:px-[26px] ' + pillPrimary}>Become a Founding Maker</a>
    </div>
  </section>
}
