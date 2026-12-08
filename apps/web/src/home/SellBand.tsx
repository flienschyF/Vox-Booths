import { href } from '../lib/router'
import { pill } from './ui'

/** Founding Maker pricing is a placeholder until Voxlumedia approves the wording. */
export const FOUNDING_MAKER_PRICING_PLACEHOLDER = 'Founding Maker pricing will be announced soon.'

export function SellBand() {
  return <section aria-labelledby="sell-title" className="vb-shell py-10 md:py-14">
    <div className="grid gap-6 rounded-2xl bg-navy p-6 text-white md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center md:p-10">
      <div>
        <h2 id="sell-title" className="m-0 font-display text-[26px] font-normal leading-tight text-white md:text-[34px]">Open your booth. Sell live.</h2>
        <p className="m-0 mt-3 max-w-[38rem] text-[16px] leading-relaxed text-[#D7DEE9]">Your booth sells around the clock. Go live during your own store hours and on Bazaar Days to meet buyers face to face.</p>
        <div className="mt-6 flex flex-col gap-3 md:flex-row">
          <a href={href('/sell')} className={pill + ' bg-white text-navy hover:bg-cream'}>Open Your Shop</a>
          <a href={href('/sell#founding')} className={pill + ' border border-white/60 text-white hover:border-white'}>Become a Founding Maker</a>
        </div>
      </div>
      <div className="rounded-2xl border border-white/20 p-5">
        <p className="m-0 text-[13px] font-semibold uppercase tracking-[.12em] text-[#F8C9A8]">Founding Makers</p>
        <p className="m-0 mt-2 text-[15px] leading-relaxed text-white">{FOUNDING_MAKER_PRICING_PLACEHOLDER}</p>
      </div>
    </div>
  </section>
}

